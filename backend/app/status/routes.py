"""A public liveness check, and the full service status for administrators."""

import anyio
from fastapi import APIRouter, Depends, Request
from starlette.concurrency import run_in_threadpool

from app.dependencies import AuthenticatedSubject, DatabaseSessions, private_response
from app.inference.client import InferenceClient, InferenceError
from app.status.schemas import Health, ServiceStatus

router = APIRouter(prefix="/api/v1", tags=["Status"])
MODEL_CHECK_SECONDS = 5


@router.get("/health")
def health() -> Health:
    return Health()


async def _model_state(client: InferenceClient | None) -> str:
    if client is None:
        return "not configured"
    try:
        with anyio.fail_after(MODEL_CHECK_SECONDS):
            await client.check_model()
    except (InferenceError, TimeoutError):
        return "unavailable"
    return "available"


@router.get("/service-status", dependencies=[Depends(private_response)])
async def service_status(
    request: Request, subject: AuthenticatedSubject, sessions: DatabaseSessions
) -> ServiceStatus:
    from app.status.service import read_queue, worker_state

    queue = await run_in_threadpool(read_queue, sessions, subject)
    return ServiceStatus(
        model=await _model_state(request.app.state.inference_client),
        worker=worker_state(queue),
        queue=queue,
    )
