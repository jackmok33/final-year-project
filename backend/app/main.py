"""FastAPI application factory: wires routers, error handling and lifespan-owned resources."""

import threading
from contextlib import AsyncExitStack, asynccontextmanager

import anyio
import httpx
from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api import ApiError
from app.assessments.english_test.config import PilotConfig, load_pilot_config
from app.assessments.flow.config import load_assessment_config
from app.assessments.review.mock_routes import router
from app.assessments.review.routes import router as review_router
from app.auth.browser import AuthBodyLimit
from app.auth.routes import router as auth_router
from app.documents.routes import router as document_router
from app.inference.client import InferenceClient
from app.inference.config import load_inference_config
from app.inference.routes import router as inference_router
from app.workspace.routes import router as workspace_router


def create_app(*, inference_transport: httpx.AsyncBaseTransport | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        config = load_inference_config()
        english_pilot = load_pilot_config()
        assessment_pilot = load_assessment_config()
        app.state.assessment_pilot = assessment_pilot
        app.state.english_test_pilot = PilotConfig(
            english_pilot.document_hashes | assessment_pilot.document_hashes,
            english_pilot.model_version,
        )
        app.state.document_database_lock = threading.Lock()
        app.state.document_database = None
        app.state.document_sessions = None
        app.state.document_upload_slots = anyio.CapacityLimiter(2)
        app.state.inference_probe_enabled = config.probe_enabled
        app.state.inference_client = None
        try:
            async with AsyncExitStack() as stack:
                if config.connection is not None:
                    app.state.inference_client = await stack.enter_async_context(
                        InferenceClient(config.connection, transport=inference_transport)
                    )
                yield
        finally:
            app.state.inference_client = None
            if app.state.document_database is not None:
                app.state.document_database.dispose()
            app.state.document_sessions = None
            app.state.document_database = None

    app = FastAPI(
        title="UCL Application Review API · Development scaffold",
        version="0.5.0",
        description=(
            "Password sign-in, PostgreSQL workspaces, applications, originals and review history. "
            "Synthetic assessments, an opt-in English-test pilot and optional inference probes."
        ),
        lifespan=lifespan,
    )
    # The website and API share one address, so no other origin is given access.
    app.add_middleware(AuthBodyLimit)
    app.include_router(auth_router)
    app.include_router(router)
    app.include_router(inference_router)
    app.include_router(document_router)
    app.include_router(workspace_router)
    app.include_router(review_router)

    @app.exception_handler(ApiError)
    async def api_error_handler(request: Request, error: ApiError):
        return JSONResponse(
            {"detail": {"code": error.code, "message": error.message}},
            status_code=error.status_code,
            headers={"Cache-Control": "private, no-store"},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, error: RequestValidationError):
        if request.url.path.startswith("/api/v1/auth/"):
            # The default response repeats the submitted values, which here include passwords.
            return JSONResponse(
                {"detail": {"code": "REQUEST_INVALID", "message": "Check the details entered."}},
                status_code=422,
                headers={"Cache-Control": "private, no-store"},
            )
        return await request_validation_exception_handler(request, error)

    return app


app = create_app()
