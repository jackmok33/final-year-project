"""Authenticated endpoints for persisted applicant review."""

from fastapi import APIRouter, Depends, Request, Response

from app.api import ApiError
from app.assessments.review.schemas import CorrectionRequest, DecisionRequest
from app.dependencies import AuthenticatedSubject, DatabaseSessions, private_response

router = APIRouter(prefix="/api/v1", tags=["Workspace"], dependencies=[Depends(private_response)])


@router.post("/applications/{application_id}/english-test-checks", status_code=202)
def run_english_test(
    application_id: str,
    request: Request,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
):
    config = request.app.state.assessment_config
    if not config.enabled:
        raise ApiError(503, "AI_NOT_CONNECTED", "The AI model is not connected to this server.")
    from app.assessments.english_test.jobs import enqueue

    return enqueue(sessions, subject, application_id, config)


@router.post("/applications/{application_id}/evaluations")
def evaluate(
    application_id: str,
    request: Request,
    response: Response,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
):
    config = request.app.state.assessment_config
    if config.enabled:
        from app.assessments.flow.jobs import enqueue

        response.status_code = 202
        return enqueue(sessions, subject, application_id, config)
    from app.assessments.review.service import run_evaluation

    return run_evaluation(sessions, subject, application_id)


@router.post("/applications/{application_id}/decisions")
def decide(
    application_id: str,
    payload: DecisionRequest,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
):
    from app.assessments.review.service import record_decision

    return record_decision(sessions, subject, application_id, payload)


@router.post("/applications/{application_id}/corrections")
def correct(
    application_id: str,
    payload: CorrectionRequest,
    request: Request,
    response: Response,
    subject: AuthenticatedSubject,
    sessions: DatabaseSessions,
):
    from app.assessments.review.service import record_correction

    config = request.app.state.assessment_config
    if config.enabled:
        response.status_code = 202
    return record_correction(sessions, subject, application_id, payload, config)
