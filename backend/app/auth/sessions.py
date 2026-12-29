"""Server-side sessions: only a digest of each cookie is stored, so rows cannot sign anyone in."""

import hashlib
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.models import User, UserSession
from app.transactions import transaction

IDLE_LIMIT = timedelta(hours=1)
SESSION_LIMIT = timedelta(hours=12)
# Screens poll every few seconds; recording use once a minute is precise enough.
TOUCH_INTERVAL = timedelta(minutes=1)


@dataclass(frozen=True)
class SignedInUser:
    id: str
    session_id: str
    must_change_password: bool


def session_digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(session: Session, user: User) -> str:
    now = datetime.now(UTC)
    session.execute(
        delete(UserSession).where(
            or_(UserSession.expires_at <= now, UserSession.last_used_at <= now - IDLE_LIMIT)
        )
    )
    token = secrets.token_urlsafe(32)
    session.add(
        UserSession(
            id=session_digest(token),
            user_id=user.id,
            last_used_at=now,
            expires_at=now + SESSION_LIMIT,
        )
    )
    return token


def end_sessions(session: Session, user_id: str) -> None:
    session.execute(delete(UserSession).where(UserSession.user_id == user_id))


def end_session(session: Session, token: str) -> str | None:
    """Return the account that was signed in, if this session still existed."""
    return session.scalar(
        delete(UserSession)
        .where(UserSession.id == session_digest(token))
        .returning(UserSession.user_id)
    )


def signed_in_user(sessions: sessionmaker[Session], token: str) -> SignedInUser:
    now = datetime.now(UTC)
    row = None
    if re.fullmatch(r"[A-Za-z0-9_-]{20,128}", token):
        with transaction(sessions) as session:
            row = session.execute(
                select(
                    UserSession.id,
                    UserSession.last_used_at,
                    User.id.label("user_id"),
                    User.active,
                    User.temporary_password_expires_at,
                )
                .join(User, User.id == UserSession.user_id)
                .where(
                    UserSession.id == session_digest(token),
                    UserSession.expires_at > now,
                    UserSession.last_used_at > now - IDLE_LIMIT,
                )
            ).one_or_none()
            if row is not None and row.last_used_at < now - TOUCH_INTERVAL:
                session.execute(
                    update(UserSession).where(UserSession.id == row.id).values(last_used_at=now)
                )
    if row is None:
        raise ApiError(401, "SIGN_IN_REQUIRED", "Your session has ended. Sign in again.")
    if not row.active:
        raise ApiError(403, "ACCOUNT_INACTIVE", "An active account is required.")
    return SignedInUser(row.user_id, row.id, row.temporary_password_expires_at is not None)
