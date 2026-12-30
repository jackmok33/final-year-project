"""Read the accounts, courses, batches and applicants that the current account may see."""

from collections import defaultdict
from collections.abc import Iterable

from sqlalchemy import Text, cast, select
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, array
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.assessments.english_test.jobs import latest_check
from app.assessments.flow.config import AssessmentConfig
from app.assessments.flow.jobs import interrupted_runs, show_interrupted
from app.assessments.shared.corrections import correction_record
from app.auth.permissions import active_account, owned_application, owned_programme
from app.models import Application, Document, Programme, StoredRubric, UploadBatch, User
from app.transactions import read_transaction
from app.workspace.records import (
    AccountRecord,
    ApplicationDetail,
    ApplicationSummary,
    BatchRecord,
    CriteriaHistory,
    CriteriaRecord,
    DocumentRecord,
    ProgrammeRecord,
)

# The long parts of a saved run. Leaving them in the database keeps applicant lists small.
RUN_DETAIL = ("sections", "justification", "provenance")


def _account_records(session: Session, users: Iterable[User]) -> list[AccountRecord]:
    users = list(users)
    owned = defaultdict(list)
    for owner, programme_id in session.execute(
        select(Programme.created_by, Programme.id)
        .where(Programme.created_by.in_([user.id for user in users]))
        .order_by(Programme.created_at, Programme.id)
    ):
        owned[owner].append(programme_id)
    return [
        AccountRecord(
            id=user.id,
            name=user.name,
            email=user.email,
            roles=(["tutor"] if user.is_tutor else []) + (["admin"] if user.is_admin else []),
            programmeIds=owned[user.id] if user.is_tutor else [],
            canPublishCriteria=user.can_publish_criteria and user.is_tutor,
            active=user.active,
            pending=user.approval_pending,
            centralAdmin=user.is_central_admin,
            createdAt=user.created_at,
        )
        for user in users
    ]


def read_account(sessions: sessionmaker[Session], subject: str) -> AccountRecord:
    with read_transaction(sessions) as session:
        return _account_records(session, [active_account(session, subject)])[0]


def list_accounts(sessions: sessionmaker[Session], subject: str) -> list[AccountRecord]:
    with read_transaction(sessions) as session:
        if not active_account(session, subject).is_admin:
            raise ApiError(403, "ACCESS_DENIED", "Administrator access is required.")
        return _account_records(
            session, session.scalars(select(User).order_by(User.created_at, User.id))
        )


def list_programmes(sessions: sessionmaker[Session], subject: str) -> list[ProgrammeRecord]:
    with read_transaction(sessions) as session:
        actor = active_account(session, subject, tutor=True)
        programmes = session.scalars(
            select(Programme)
            .where(Programme.created_by == actor.id)
            .order_by(Programme.created_at, Programme.id)
        ).all()
        years = defaultdict(list)
        for programme_id, year in session.execute(
            select(Application.programme_id, Application.intake_year)
            .where(Application.programme_id.in_([row.id for row in programmes]))
            .distinct()
            .order_by(Application.programme_id, Application.intake_year)
        ):
            years[programme_id].append(year)
        return [
            ProgrammeRecord(
                id=row.id,
                name=row.name,
                code=row.code,
                year=row.year,
                department=row.department,
                description=row.description,
                createdBy=row.created_by,
                intakeYears=years[row.id],
            )
            for row in programmes
        ]


def _criteria_records(session: Session, programme_id: str) -> list[CriteriaRecord]:
    rows = session.scalars(
        select(StoredRubric)
        .where(StoredRubric.programme_id == programme_id)
        .order_by(StoredRubric.created_at, StoredRubric.id)
    )
    return [
        CriteriaRecord(
            **row.criteria,
            id=row.id,
            programmeId=row.programme_id,
            version=row.version,
            createdAt=row.created_at,
        )
        for row in rows
    ]


def list_criteria(
    sessions: sessionmaker[Session], subject: str, programme_id: str
) -> CriteriaHistory:
    with read_transaction(sessions) as session:
        actor = active_account(session, subject, tutor=True)
        programme = owned_programme(session, actor, programme_id)
        return CriteriaHistory(
            rubrics=_criteria_records(session, programme.id), activeId=programme.active_rubric_id
        )


def _batch_records(session: Session, programme_id: str) -> list[BatchRecord]:
    rows = session.scalars(
        select(UploadBatch)
        .where(UploadBatch.programme_id == programme_id)
        .order_by(UploadBatch.uploaded_at, UploadBatch.id)
    )
    records, count = [], defaultdict(int)
    for row in rows:
        count[row.intake_year] += 1
        records.append(
            BatchRecord(
                id=row.id,
                programmeId=row.programme_id,
                intakeYear=row.intake_year,
                filename=row.filename,
                source=row.source,
                uploadedAt=row.uploaded_at,
                sequence=count[row.intake_year],
            )
        )
    return records


def list_batches(
    sessions: sessionmaker[Session], subject: str, programme_id: str
) -> list[BatchRecord]:
    with read_transaction(sessions) as session:
        actor = active_account(session, subject, tutor=True)
        return _batch_records(session, owned_programme(session, actor, programme_id).id)


def read_batch(sessions: sessionmaker[Session], subject: str, batch_id: str) -> BatchRecord:
    with read_transaction(sessions) as session:
        actor = active_account(session, subject, tutor=True)
        programme_id = session.scalar(
            select(UploadBatch.programme_id)
            .join(Programme, Programme.id == UploadBatch.programme_id)
            .where(UploadBatch.id == batch_id, Programme.created_by == actor.id)
        )
        if programme_id is None:
            raise ApiError(404, "BATCH_NOT_FOUND", "Upload batch not found.")
        return next(b for b in _batch_records(session, programme_id) if b.id == batch_id)


def list_applications(
    sessions: sessionmaker[Session], subject: str, programme_id: str
) -> list[ApplicationSummary]:
    with read_transaction(sessions) as session:
        actor = active_account(session, subject, tutor=True)
        programme = owned_programme(session, actor, programme_id)
        document_types = defaultdict(list)
        for application_id, document_type in session.execute(
            select(Document.application_id, Document.document_type)
            .join(Application, Application.id == Document.application_id)
            .where(Application.programme_id == programme.id)
            .distinct()
            .order_by(Document.application_id, Document.document_type)
        ):
            document_types[application_id].append(document_type)
        latest_run = Application.review_state["runs"][-1].op("-", return_type=JSONB)(
            cast(array(RUN_DETAIL), ARRAY(Text))
        )
        rows = session.execute(
            select(
                Application.id,
                Application.candidate_reference,
                Application.programme_id,
                Application.intake_year,
                Application.batch_id,
                Application.submitted_at,
                Application.fixture,
                latest_run.label("run"),
                Application.review_state["decisions"][-1].label("decision"),
            )
            .where(Application.programme_id == programme.id)
            # A whole batch shares one time, so list it by name as its queue runs.
            .order_by(Application.submitted_at, Application.candidate_reference, Application.id)
        ).all()
        interrupted = interrupted_runs(session)
        return [
            ApplicationSummary(
                id=row.id,
                candidate=row.candidate_reference,
                programmeId=row.programme_id,
                intakeYear=row.intake_year,
                batchId=row.batch_id,
                submittedAt=row.submitted_at,
                fixture=row.fixture,
                documentTypes=document_types[row.id],
                runs=[show_interrupted(row.run, interrupted)] if row.run else [],
                decisions=[row.decision] if row.decision else [],
            )
            for row in rows
        ]


def read_application(
    sessions: sessionmaker[Session], subject: str, application_id: str, config: AssessmentConfig
) -> ApplicationDetail:
    with read_transaction(sessions) as session:
        actor = active_account(session, subject, tutor=True)
        row = owned_application(session, actor.id, application_id)
        documents = [
            DocumentRecord.model_validate(document)
            for document in session.execute(
                select(
                    Document.id,
                    Document.application_id.label("applicationId"),
                    Document.document_type.label("type"),
                    Document.filename.label("name"),
                    Document.size_bytes.label("size"),
                    Document.page_count.label("pages"),
                    Document.sha256.label("hash"),
                )
                .where(Document.application_id == row.id)
                .order_by(Document.position, Document.uploaded_at, Document.id)
            )
        ]
        interrupted = interrupted_runs(session)
        application = {
            "id": row.id,
            "candidate": row.candidate_reference,
            "programmeId": row.programme_id,
            "intakeYear": row.intake_year,
            "batchId": row.batch_id,
            "submittedAt": row.submitted_at,
            "fixture": row.fixture,
            "documentIds": [document.id for document in documents],
            "runs": [show_interrupted(run, interrupted) for run in row.review_state["runs"]],
            "corrections": [correction_record(c) for c in row.review_state["corrections"]],
            "decisions": row.review_state["decisions"],
        }
        report = next((d for d in documents if d.type == "english_test"), None)
        if report is not None:
            check = latest_check(session, row.id, report.id)
            # A report that has not been checked is offered only when a check can run.
            if check is not None or config.enabled:
                application["englishTestCheck"] = check
        return ApplicationDetail(
            application=application,
            documents=documents,
            rubrics=_criteria_records(session, row.programme_id),
        )
