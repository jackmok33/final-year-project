"""Browser-facing protection: the session cookie, same-origin checks and small request bodies."""

from urllib.parse import urlsplit

from fastapi import Request, Response
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.api import ApiError

# The __Host- prefix makes browsers insist on HTTPS, this exact host and the whole site path.
SECURE_COOKIE = "__Host-ucl-session"
# Used only when the page itself is open on this computer over plain HTTP.
LOCAL_COOKIE = "ucl-session"
LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
MAX_AUTH_BODY_BYTES = 16384


def _local_page(request: Request) -> bool:
    origin = urlsplit(request.headers.get("origin", ""))
    return origin.scheme == "http" and origin.hostname in LOOPBACK_HOSTS


def read_session_cookie(request: Request) -> str | None:
    token = request.cookies.get(SECURE_COOKIE)
    if token is None and request.url.hostname in LOOPBACK_HOSTS:
        token = request.cookies.get(LOCAL_COOKIE)
    return token


def set_session_cookie(request: Request, response: Response, token: str) -> None:
    # No expiry date: the browser drops it on close, and the server enforces both time limits.
    local = _local_page(request)
    response.set_cookie(
        LOCAL_COOKIE if local else SECURE_COOKIE,
        token,
        path="/",
        secure=not local,
        httponly=True,
        samesite="strict",
    )


def clear_session_cookie(request: Request, response: Response) -> None:
    local = _local_page(request)
    response.delete_cookie(
        LOCAL_COOKIE if local else SECURE_COOKIE,
        path="/",
        secure=not local,
        httponly=True,
        samesite="strict",
    )


def require_same_origin(request: Request) -> None:
    """Refuse changes sent by another website, in addition to the SameSite cookie."""
    if request.method in SAFE_METHODS:
        return
    site = request.headers.get("sec-fetch-site")
    if site is not None:
        allowed = site == "same-origin"
    else:
        origin = urlsplit(request.headers.get("origin", ""))
        allowed = bool(origin.netloc) and origin.netloc == request.headers.get("host")
    if not allowed:
        raise ApiError(403, "CROSS_SITE_REQUEST", "This request did not come from this website.")


class AuthBodyLimit:
    """Sign-in and registration are public, so bound their bodies before they are read."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["path"].startswith("/api/v1/auth/"):
            headers = dict(scope["headers"])
            length = headers.get(b"content-length", b"0")
            if (
                b"transfer-encoding" in headers
                or not length.isdigit()
                or len(length) > 9
                or int(length) > MAX_AUTH_BODY_BYTES
            ):
                await JSONResponse(
                    {"detail": {"code": "REQUEST_TOO_LARGE", "message": "Request too large."}},
                    status_code=413,
                )(scope, receive, send)
                return
        await self.app(scope, receive, send)
