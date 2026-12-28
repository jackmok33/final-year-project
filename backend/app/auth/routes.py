"""Public sign-in and registration endpoints, and the signed-in person's own account."""

from fastapi import APIRouter, Depends, Request, Response

from app.auth.browser import (
    clear_session_cookie,
    read_session_cookie,
    require_same_origin,
    set_session_cookie,
)
from app.auth.schemas import (
    PasswordChange,
    RegistrationRequest,
    SignedInAccount,
    SignInRequest,
)
from app.dependencies import CurrentUser, DatabaseSessions, private_response

router = APIRouter(
    prefix="/api/v1/auth",
    tags=["Accounts"],
    dependencies=[Depends(private_response), Depends(require_same_origin)],
)

# The route-local imports keep SQLAlchemy out of FastAPI startup and public diagnostics.


@router.post("/sign-in")
def sign_in(
    payload: SignInRequest, request: Request, response: Response, sessions: DatabaseSessions
) -> SignedInAccount:
    from app.auth import service

    account, token = service.sign_in(sessions, payload, read_session_cookie(request))
    set_session_cookie(request, response, token)
    return account


@router.post("/sign-out", status_code=204)
def sign_out(request: Request, response: Response, sessions: DatabaseSessions) -> None:
    from app.auth import service

    token = read_session_cookie(request)
    if token:
        service.sign_out(sessions, token)
    clear_session_cookie(request, response)


@router.get("/session")
def session(user: CurrentUser, sessions: DatabaseSessions) -> SignedInAccount:
    from app.auth import service

    return service.signed_in_account(sessions, user.id)


@router.post("/password")
def change_password(
    payload: PasswordChange,
    request: Request,
    response: Response,
    user: CurrentUser,
    sessions: DatabaseSessions,
) -> SignedInAccount:
    from app.auth import service

    account, token = service.change_password(sessions, user.id, payload)
    set_session_cookie(request, response, token)
    return account


@router.post("/registrations", status_code=202)
def request_account(payload: RegistrationRequest, sessions: DatabaseSessions) -> dict[str, str]:
    from app.auth import service

    service.request_account(sessions, payload)
    return {"status": "received"}
