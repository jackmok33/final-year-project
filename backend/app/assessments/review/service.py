"""Persist assessment runs, tutor decisions and corrected facts."""

import copy
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.assessments.flow.config import AssessmentConfig
from app.assessments.review.mock import FIXTURES, MockEvaluationService, UnsupportedMockCase
from app.assessments.review.schemas import (
    CorrectionRequest,
    CriteriaContext,
    DecisionRequest,
    DocumentReference,
    MockAssessmentRequest,
)
from app.assessments.shared.corrections import current_corrections, percentage
from app.audit import record_audit
from app.auth.permissions import active_account, owned_application
from app.models import Application, Document, Programme, StoredRubric, User
from app.transactions import transaction

# Keeps a section's corrected facts within Qwen's judgement context.
MAX_SECTION_CORRECTIONS = 8


def _ready_run(application: Application, run_id: str) -> dict:
    runs = application.review_state["runs"]
    run = runs[-1] if runs else None
    if (
        not run
        or run["id"] != run_id
        or run["status"] in {"queued", "running", "failed"}
        or any(flag["code"] == "BACKEND_UNAVAILABLE" for flag in run["flags"])
    ):
        raise ApiError(
            409,
            "ASSESSMENT_NOT_READY",
            "Review the latest successful assessment before saving.",
        )
    return run


def _not_connected() -> ApiError:
    return ApiError(
        503,
        "ASSESSMENT_UNAVAILABLE",
        "The AI model is not connected to this server. No scores have been generated.",
    )


def _evaluate_fixture(session: Session, application: Application, grade: float | None) -> dict:
    programme = session.get(Programme, application.programme_id)
    rubric = (
        session.get(StoredRubric, programme.active_rubric_id)
        if programme.active_rubric_id
        else None
    )
    if (
        application.fixture != FIXTURES.get(application.id)
        or application.id not in FIXTURES
        or rubric is None
        or rubric.criteria["weights"].get("references", 0) > 0
    ):
        raise _not_connected()
    criteria = {
        **rubric.criteria,
        "id": rubric.id,
        "version": rubric.version,
        "weights": {k: v for k, v in rubric.criteria["weights"].items() if k != "references"},
    }
    documents = session.execute(
        select(Document.id, Document.document_type, Document.page_count).where(
            Document.application_id == application.id,
            Document.document_type.in_(["transcript", "cv", "statement"]),
        )
    ).all()
    try:
        request = MockAssessmentRequest(
            application_id=application.id,
            criteria=CriteriaContext.model_validate(criteria),
            documents=[
                DocumentReference(id=d.id, type=d.document_type, pages=d.page_count)
                for d in documents
            ],
            grade=grade,
            parent_run_id=(
                application.review_state["runs"][-1]["id"]
                if application.review_state["runs"]
                else None
            ),
            model_available=programme.model_available,
        )
        return (
            MockEvaluationService()
            .evaluate(request)
            .model_dump(by_alias=True, mode="json", exclude_none=False)
        )
    except UnsupportedMockCase:
        raise _not_connected() from None


def _review_context(
    session: Session, subject: str, application_id: str
) -> tuple[User, Application]:
    actor = active_account(session, subject, tutor=True)
    application = owned_application(session, actor.id, application_id, write=True)
    return actor, application


def run_evaluation(sessions: sessionmaker[Session], subject: str, application_id: str) -> dict:
    with transaction(sessions) as session:
        actor, application = _review_context(session, subject, application_id)
        state = copy.deepcopy(application.review_state)
        latest = state["runs"][-1] if state["runs"] else None
        if latest and latest["status"] in {"queued", "running"}:
            raise ApiError(409, "ASSESSMENT_RUNNING", "An evaluation is already in progress.")
        grade = (latest or {}).get("extractedGrade", 74)
        for correction in current_corrections(state["corrections"]):
            if correction.section == "academic":
                corrected = percentage(correction.value)
                grade = grade if corrected is None else corrected
        state["runs"].append(_evaluate_fixture(session, application, grade))
        application.review_state = state
        record_audit(session, actor, "evaluate", application.id)
    return {}


def record_decision(
    sessions: sessionmaker[Session], subject: str, application_id: str, payload: DecisionRequest
) -> dict:
    with transaction(sessions) as session:
        actor, application = _review_context(session, subject, application_id)
        run = _ready_run(application, payload.run_id)
        state = copy.deepcopy(application.review_state)
        decision = {
            "runId": run["id"],
            "outcome": payload.outcome,
            "reason": payload.reason.strip(),
        }
        if state["decisions"] and all(
            state["decisions"][-1].get(key) == value for key, value in decision.items()
        ):
            return {}
        state["decisions"].append(
            {
                **decision,
                "id": str(uuid4()),
                "recommendation": run["recommendation"],
                "actor": actor.id,
                "at": datetime.now(UTC).isoformat(),
            }
        )
        application.review_state = state
        record_audit(session, actor, "decision", application.id)
    return {}


def record_correction(
    sessions: sessionmaker[Session],
    subject: str,
    application_id: str,
    payload: CorrectionRequest,
    config: AssessmentConfig,
) -> dict:
    """Save a tutor's corrected fact and score its section again with the fact in place."""
    with transaction(sessions) as session:
        actor, application = _review_context(session, subject, application_id)
        run = _ready_run(application, payload.run_id)
        document = session.get(Document, payload.document_id)
        if (
            document is None
            or document.application_id != application.id
            or payload.page > document.page_count
        ):
            raise ApiError(
                422, "CORRECTION_INVALID", "Choose a page of this applicant's documents."
            )
        state = copy.deepcopy(application.review_state)
        applied = [
            c for c in current_corrections(state["corrections"]) if c.section == payload.section
        ]
        readings = {
            citation["claim"]
            for section in run["sections"]
            if section["key"] == payload.section
            for citation in section["citations"]
        } | {c.value for c in applied}
        if payload.original is not None and payload.original not in readings:
            raise ApiError(
                422, "CORRECTION_INVALID", "Choose a fact from the latest assessment to correct."
            )
        known = payload.value in {c.value for c in applied}
        if payload.original == payload.value or (known and payload.original is None):
            raise ApiError(422, "CORRECTION_UNCHANGED", "This fact is already recorded.")
        # Correcting a correction, or replacing another reading with it, adds no new fact.
        if len(applied) >= MAX_SECTION_CORRECTIONS and not (
            known or payload.original in {c.value for c in applied}
        ):
            raise ApiError(
                409, "CORRECTION_LIMIT", "This section has reached its limit of corrected facts."
            )
        state["corrections"].append(
            {
                "id": str(uuid4()),
                "runId": run["id"],
                "section": payload.section,
                "original": payload.original,
                "value": payload.value,
                "reason": payload.reason,
                "citation": {
                    "documentId": document.id,
                    "page": payload.page,
                    "claim": payload.value,
                },
                "actor": actor.id,
                "at": datetime.now(UTC).isoformat(),
            }
        )
        record_audit(session, actor, "correction", application.id)
        if config.enabled:
            from app.assessments.flow.jobs import queue_run

            application.review_state = state
            return queue_run(session, actor, application, config, corrected_section=payload.section)
        # The scripted samples can only be scored again on a corrected grade.
        grade = percentage(payload.value) if payload.section == "academic" else None
        if grade is None:
            raise _not_connected()
        state["runs"].append(_evaluate_fixture(session, application, grade))
        application.review_state = state
    return {}
