"""Owned, idempotent jobs and atomic assessment-run persistence."""

import copy
import hashlib
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select

from app.api import ApiError
from app.assessments.english_test.jobs import expire_checks
from app.assessments.english_test.schemas import PROMPT_VERSION, RULE_VERSION
from app.assessments.flow.config import AssessmentConfig, workflow_fingerprint
from app.assessments.flow.orchestrator import PreviousAssessment
from app.assessments.flow.schemas import FLOW_VERSION
from app.assessments.shared.contracts import CourseCriteria, SectionKey, SectionResult
from app.assessments.shared.corrections import TutorCorrection, current_corrections
from app.assessments.shared.documents import SourceDocument
from app.audit import record_audit
from app.auth.permissions import active_account, owned_application
from app.inference.call_log import summarise_calls
from app.models import (
    Application,
    AssessmentJob,
    Document,
    EnglishTestCheck,
    Programme,
    StoredRubric,
    User,
)
from app.transactions import read_transaction, transaction

# Longer than the orchestrator's 30-minute run limit, so a live run never loses its lease.
LEASE = timedelta(minutes=35)
# A job that was started this often and still did not finish is marked as failed.
MAX_ATTEMPTS = 3
INTERRUPTED = "The assessment worker was interrupted. Retry the evaluation."


def failed_run(run: dict, reason: str) -> dict:
    return {
        **run,
        "status": "failed",
        "finishAt": datetime.now(UTC).isoformat(),
        "overall": None,
        "sections": [],
        "error": reason,
        "justification": {"summary": "", "citations": [], "rules": []},
        "flags": [{"code": "BACKEND_UNAVAILABLE", "message": reason, "critical": True}],
    }


def save_run(session, job, values):
    application = session.scalar(
        select(Application).where(Application.id == job.application_id).with_for_update()
    )
    if application is None:
        return
    state = copy.deepcopy(application.review_state)
    state["runs"] = [{**run, **values} if run["id"] == job.id else run for run in state["runs"]]
    application.review_state = state


def expire(session):
    jobs = session.scalars(
        select(AssessmentJob)
        .where(AssessmentJob.status == "running", AssessmentJob.lease_until <= datetime.now(UTC))
        .with_for_update(skip_locked=True)
    ).all()
    for job in jobs:
        job.status = "failed"
        job.lease_until = None
        save_run(session, job, failed_run({}, INTERRUPTED))


def enqueue(sessions, subject: str, application_id: str, config: AssessmentConfig) -> dict:
    with transaction(sessions) as session:
        actor = active_account(session, subject, tutor=True)
        application = owned_application(session, subject, application_id, write=True)
        active = session.scalar(
            select(AssessmentJob).where(
                AssessmentJob.application_id == application.id,
                AssessmentJob.status.in_(["queued", "running"]),
            )
        )
        if active and (active.status == "queued" or active.lease_until > datetime.now(UTC)):
            return {"id": active.id, "status": active.status}
        if active:
            active.status = "failed"
            active.lease_until = None
            save_run(session, active, failed_run({}, INTERRUPTED))
            session.flush()
        return queue_run(session, actor, application, config)


def queue_run(
    session,
    actor: User,
    application: Application,
    config: AssessmentConfig,
    *,
    corrected_section: SectionKey | None = None,
) -> dict:
    """Queue an assessment, or only the corrected section when nothing else has changed."""
    documents = session.execute(
        select(Document.id, Document.sha256, Document.document_type, Document.page_count)
        .where(Document.application_id == application.id)
        .order_by(Document.position, Document.id)
    ).all()
    if not documents:
        raise ApiError(422, "DOCUMENTS_MISSING", "Upload the applicant's PDFs before assessing.")
    programme = session.get(Programme, application.programme_id)
    rubric = session.get(StoredRubric, programme.active_rubric_id)
    if rubric is None:
        raise ApiError(422, "CRITERIA_MISSING", "Save course criteria before assessing.")
    criteria = CourseCriteria.model_validate(
        {**rubric.criteria, "id": rubric.id, "version": rubric.version, "name": programme.name}
    )
    identity = str(uuid4())
    state = copy.deepcopy(application.review_state)
    previous = state["runs"][-1] if state["runs"] else None
    inputs = {
        "documents": [
            dict(id=d.id, sha256=d.sha256, type=d.document_type, pages=d.page_count)
            for d in documents
        ],
        "criteria": criteria.model_dump(by_alias=True),
        "model": config.model_version,
        "flow": FLOW_VERSION,
        "workflowHash": workflow_fingerprint(),
    }
    # Saved sections can be kept only if they came from these same inputs and prompts.
    unchanged = previous is not None and all(
        (previous.get("provenance") or {}).get(key) == value for key, value in inputs.items()
    )
    inputs["corrections"] = [
        item.model_dump(by_alias=True) for item in current_corrections(state["corrections"])
    ]
    if corrected_section and unchanged:
        inputs["reassess"] = {"section": corrected_section, "runId": previous["id"]}
    session.add(
        AssessmentJob(
            id=identity,
            application_id=application.id,
            requested_by=actor.id,
            status="queued",
            # The database default is the same for a whole upload, which would lose its order.
            created_at=datetime.now(UTC),
            inputs=inputs,
        )
    )
    now = datetime.now(UTC).isoformat()
    state["runs"].append(
        {
            "id": identity,
            "applicationId": application.id,
            "rubricId": rubric.id,
            "startedAt": now,
            "finishAt": now,
            "status": "queued",
            "sections": [],
            "overall": None,
            "recommendation": "Further review",
            "justification": {"summary": "", "citations": [], "rules": []},
            "flags": [],
            "extractedGrade": None,
            "parentRunId": previous["id"] if previous else None,
            "simulated": False,
            "evaluationSource": "qwen-langgraph",
        }
    )
    application.review_state = state
    record_audit(session, actor, "queue_assessment", application.id)
    return {"id": identity, "status": "queued"}


def has_waiting(sessions) -> bool:
    """Whether any assessment or English check is queued, after closing abandoned ones."""
    with transaction(sessions) as session:
        expire(session)
        expire_checks(session, datetime.now(UTC))
        return any(
            session.scalar(select(table.id).where(table.status == "queued").limit(1))
            for table in (AssessmentJob, EnglishTestCheck)
        )


def claim(sessions):
    with transaction(sessions) as session:
        expire(session)
        job = session.scalar(
            select(AssessmentJob)
            .where(AssessmentJob.status == "queued")
            .order_by(AssessmentJob.created_at, AssessmentJob.id)
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        if job:
            job.status = "running"
            job.attempts += 1
            job.lease_until = datetime.now(UTC) + LEASE
            save_run(session, job, {"status": "running"})
        return job


def load_corrections(application: Application, inputs: dict) -> dict:
    """The corrected facts, and the saved results to keep when one section runs again."""
    options: dict = {
        "corrections": [TutorCorrection.model_validate(c) for c in inputs.get("corrections", [])]
    }
    if reassess := inputs.get("reassess"):
        run = next(r for r in application.review_state["runs"] if r["id"] == reassess["runId"])
        options["previous"] = PreviousAssessment(
            section=reassess["section"],
            sections={s["key"]: SectionResult.model_validate(s) for s in run["sections"]},
            english=run["englishEligibility"],
        )
    return options


def load_inputs(sessions, job, config):
    if (
        job.inputs["model"] != config.model_version
        or job.inputs["flow"] != FLOW_VERSION
        or job.inputs["workflowHash"] != workflow_fingerprint()
    ):
        raise ValueError("The worker version changed. Retry with the active worker.")
    with read_transaction(sessions) as session:
        active_account(session, job.requested_by, tutor=True)
        application = owned_application(session, job.requested_by, job.application_id)
        documents = {}
        for source in job.inputs["documents"]:
            document = session.get(Document, source["id"])
            if (
                document is None
                or document.application_id != job.application_id
                or document.document_type != source["type"]
                or document.sha256 != source["sha256"]
                or document.page_count != source["pages"]
                or hashlib.sha256(document.pdf_bytes).hexdigest() != source["sha256"]
            ):
                raise ValueError("An assessment source changed after it was queued.")
            documents.setdefault(source["type"], []).append(
                SourceDocument(document.id, document.pdf_bytes, document.page_count)
            )
        criteria = CourseCriteria.model_validate(job.inputs["criteria"])
        return documents, criteria, load_corrections(application, job.inputs)


def held_job(session, job) -> AssessmentJob | None:
    """The saved job, unless this worker has lost its lease on it."""
    current = session.scalar(
        select(AssessmentJob).where(AssessmentJob.id == job.id).with_for_update()
    )
    if (
        current is None
        or current.status != "running"
        or current.lease_until != job.lease_until
        or current.lease_until <= datetime.now(UTC)
    ):
        return None
    return current


def requeue(sessions, job) -> bool:
    """Return an unfinished job to its place in the queue; false once its attempts are used."""
    with transaction(sessions) as session:
        current = held_job(session, job)
        if current is None or current.attempts >= MAX_ATTEMPTS:
            return False
        current.status = "queued"
        current.lease_until = None
        save_run(session, current, {"status": "queued"})
        return True


def finish(sessions, job, *, result=None, error=None, calls=None, served_model=None):
    with transaction(sessions) as session:
        current = held_job(session, job)
        if current is None:
            return
        try:
            active_account(session, current.requested_by, tutor=True)
            owned_application(session, current.requested_by, current.application_id, write=True)
        except ApiError:
            result = None
            error = "Course access changed while the assessment was running."
        current.status = "completed" if result is not None else "failed"
        current.lease_until = None
        current.model_calls = calls
        values = (
            {**result, "status": "awaiting review", "finishAt": datetime.now(UTC).isoformat()}
            if result is not None
            else failed_run({}, error)
        )
        # The run shows totals; the raw replies stay on the private job record.
        values["provenance"] = {
            **current.inputs,
            "servedModel": served_model,
            "usage": summarise_calls(calls or []),
        }
        save_run(session, current, values)
        # A section run on corrected facts keeps the English result that is already saved.
        reused = "reassess" in current.inputs
        english = None if reused else (result or {}).get("englishEligibility")
        english_source = next(
            (source for source in current.inputs["documents"] if source["type"] == "english_test"),
            None,
        )
        if english is not None and english_source is not None:
            available = english.get("reason") != "unavailable"
            session.add(
                EnglishTestCheck(
                    application_id=current.application_id,
                    requested_by=current.requested_by,
                    document_id=english_source["id"],
                    document_hash=english_source["sha256"],
                    created_at=datetime.now(UTC),
                    status="completed" if available else "failed",
                    prompt_version=PROMPT_VERSION,
                    model_version=current.inputs["model"],
                    rule_version=RULE_VERSION,
                    result={
                        key: value
                        for key, value in english.items()
                        if key not in {"documentId", "page"}
                    }
                    if available
                    else None,
                    error=None if available else "unavailable",
                )
            )


def interrupted_runs(session) -> set[str]:
    """Runs whose worker stopped. A worker marks them failed when it next looks for work."""
    return set(
        session.scalars(
            select(AssessmentJob.id).where(
                AssessmentJob.status == "running", AssessmentJob.lease_until <= datetime.now(UTC)
            )
        )
    )


def show_interrupted(run: dict, interrupted: set[str]) -> dict:
    return failed_run(run, INTERRUPTED) if run["id"] in interrupted else run
