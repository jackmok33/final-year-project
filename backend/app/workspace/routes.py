"""Authenticated workspace, course, account and applicant endpoints."""

import anyio
from fastapi import APIRouter, Depends, Request
from starlette.concurrency import run_in_threadpool

from app.api import ApiError
from app.dependencies import AuthenticatedSubject, DatabaseSessions, private_response
from app.workspace.records import (
    AccountRecord,
    ApplicationDetail,
    ApplicationSummary,
    BatchRecord,
    CriteriaHistory,
    ProgrammeRecord,
)
from app.workspace.schemas import (
    AccountUpdate,
    CriteriaUpdate,
    DeleteApplicationRequest,
    ProgrammeCreate,
)
from app.workspace.uploads import read_upload

router = APIRouter(prefix="/api/v1", tags=["Workspace"], dependencies=[Depends(private_response)])

# The route-local imports keep SQLAlchemy out of FastAPI startup and public diagnostics.


@router.get("/me")
def me(subject: AuthenticatedSubject, sessions: DatabaseSessions) -> AccountRecord:
    from app.workspace import queries

    return queries.read_account(sessions, subject)


@router.get("/accounts")
def list_accounts(subject: AuthenticatedSubject, sessions: DatabaseSessions) -> list[AccountRecord]:
    from app.workspace import queries

    return queries.list_accounts(sessions, subject)


@router.get("/programmes")
def list_programmes(
    subject: AuthenticatedSubject, sessions: DatabaseSessions
) -> list[ProgrammeRecord]:
    from app.workspace import queries

    return queries.list_programmes(sessions, subject)


@router.get("/programmes/{programme_id}/criteria")
def list_criteria(
    programme_id: str, subject: AuthenticatedSubject, sessions: DatabaseSessions
) -> CriteriaHistory:
    from app.workspace import queries

    return queries.list_criteria(sessions, subject, programme_id)


@router.get("/programmes/{programme_id}/batches")
def list_batches(
    programme_id: str, subject: AuthenticatedSubject, sessions: DatabaseSessions
) -> list[BatchRecord]:
    from app.workspace import queries

    return queries.list_batches(sessions, subject, programme_id)


@router.get("/batches/{batch_id}")
def read_batch(
    batch_id: str, subject: AuthenticatedSubject, sessions: DatabaseSessions
) -> BatchRecord:
    from app.workspace import queries

    return queries.read_batch(sessions, subject, batch_id)


@router.get("/programmes/{programme_id}/applications")
def list_applications(
    programme_id: str, subject: AuthenticatedSubject, sessions: DatabaseSessions
) -> list[ApplicationSummary]:
    from app.workspace import queries

    return queries.list_applications(sessions, subject, programme_id)


@router.get("/applications/{application_id}")
def read_application(
    application_id: str,
    request: Request,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
) -> ApplicationDetail:
    from app.workspace import queries

    return queries.read_application(
        sessions, subject, application_id, request.app.state.assessment_config
    )


@router.post("/programmes", status_code=201)
def create_programme(
    payload: ProgrammeCreate, subject: AuthenticatedSubject, sessions: DatabaseSessions
):
    from app.workspace import programmes

    return programmes.create_programme(sessions, subject, payload.name)


@router.put("/programmes/{programme_id}/criteria")
def save_criteria(
    programme_id: str,
    payload: CriteriaUpdate,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
):
    from app.workspace import programmes

    return programmes.save_criteria(sessions, subject, programme_id, payload)


@router.post("/accounts", status_code=201)
def create_account(
    payload: AccountUpdate, subject: AuthenticatedSubject, sessions: DatabaseSessions
):
    from app.workspace import accounts

    return accounts.save_account(sessions, subject, None, payload)


@router.put("/accounts/{account_id}")
def save_account(
    account_id: str,
    payload: AccountUpdate,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
):
    from app.workspace import accounts

    return accounts.save_account(sessions, subject, account_id, payload)


@router.post("/accounts/{account_id}/approval")
def approve_account(account_id: str, subject: AuthenticatedSubject, sessions: DatabaseSessions):
    from app.workspace import accounts

    return accounts.approve_account(sessions, subject, account_id)


@router.delete("/accounts/{account_id}/approval")
def reject_account(account_id: str, subject: AuthenticatedSubject, sessions: DatabaseSessions):
    from app.workspace import accounts

    return accounts.reject_account(sessions, subject, account_id)


@router.post("/accounts/{account_id}/temporary-password")
def issue_temporary_password(
    account_id: str, subject: AuthenticatedSubject, sessions: DatabaseSessions
):
    from app.workspace import accounts

    return accounts.issue_temporary_password(sessions, subject, account_id)


async def _create(programme_id: str, request: Request, subject: str, sessions, *, batch: bool):
    from app.workspace.applications import create_applications
    from app.workspace.programmes import check_programme_access

    await run_in_threadpool(check_programme_access, sessions, subject, programme_id)
    try:
        request.app.state.document_upload_slots.acquire_nowait()
    except anyio.WouldBlock:
        raise ApiError(503, "DOCUMENT_UPLOAD_BUSY", "Uploads are busy. Try again later.") from None
    try:
        manifest, files = await read_upload(request, batch=batch)
        return await run_in_threadpool(
            create_applications,
            sessions,
            subject,
            programme_id,
            manifest,
            files,
            request.app.state.assessment_config,
        )
    finally:
        request.app.state.document_upload_slots.release()


@router.post("/programmes/{programme_id}/applications", status_code=201)
async def create_application(
    programme_id: str, request: Request, subject: AuthenticatedSubject, sessions: DatabaseSessions
):
    return await _create(programme_id, request, subject, sessions, batch=False)


@router.post("/programmes/{programme_id}/batches", status_code=201)
async def create_batch(
    programme_id: str, request: Request, subject: AuthenticatedSubject, sessions: DatabaseSessions
):
    return await _create(programme_id, request, subject, sessions, batch=True)


@router.delete("/applications/{application_id}")
def delete_application(
    application_id: str,
    payload: DeleteApplicationRequest,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
):
    from app.workspace import applications

    return applications.delete_application(sessions, subject, application_id)
