"""Session authentication and lazy PostgreSQL sessions for protected routes."""

from typing import Annotated, Any

from fastapi import Depends, Header, Request, Response

from app.api import ApiError
from app.auth.browser import read_session_cookie, require_same_origin


def session_token(request: Request) -> str:
    # Reject signed-out requests before any database work.
    token = read_session_cookie(request)
    if not token:
        raise ApiError(401, "SIGN_IN_REQUIRED", "Your session has ended. Sign in again.")
    return token


def get_database_sessions(request: Request) -> Any:
    # No database URL, import or connection is needed for ordinary mock/health requests.
    from app.db import create_db_engine, session_factory

    state = request.app.state
    with state.document_database_lock:
        if state.document_sessions is None:
            try:
                engine = create_db_engine()
            except ValueError:
                raise ApiError(
                    503, "DOCUMENT_STORAGE_UNAVAILABLE", "Configure the document database."
                ) from None
            state.document_database = engine
            state.document_sessions = session_factory(engine)
    return state.document_sessions


DatabaseSessions = Annotated[Any, Depends(get_database_sessions)]


def current_user(
    token: Annotated[str, Depends(session_token)],
    _same_origin: Annotated[None, Depends(require_same_origin)],
    sessions: DatabaseSessions,
    x_account_id: Annotated[str | None, Header()] = None,
) -> Any:
    from app.auth.sessions import signed_in_user

    user = signed_in_user(sessions, token)
    # Tabs share one cookie. Refuse a tab still showing the account that was signed in before.
    if x_account_id is not None and x_account_id != user.id:
        raise ApiError(
            409, "ACCOUNT_SWITCHED", "Your signed-in account has changed. Reload the page."
        )
    return user


CurrentUser = Annotated[Any, Depends(current_user)]


def authenticated_subject(user: CurrentUser) -> str:
    if user.must_change_password:
        raise ApiError(403, "PASSWORD_CHANGE_REQUIRED", "Choose a new password to continue.")
    return user.id


AuthenticatedSubject = Annotated[str, Depends(authenticated_subject)]


def private_response(response: Response) -> None:
    response.headers["Cache-Control"] = "private, no-store"
