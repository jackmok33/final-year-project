"""Slow down password guessing against one email address, whether or not it has an account."""

import hashlib
import math
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.audit import record_audit
from app.models import SignInThrottle, User
from app.transactions import transaction

FREE_ATTEMPTS = 5
FIRST_PAUSE = timedelta(minutes=1)
LONGEST_PAUSE = timedelta(minutes=15)
FORGET_AFTER = timedelta(hours=24)


def _key(email: str) -> str:
    # People sometimes type a password into the email box, so never store what was typed.
    return hashlib.sha256(email.encode()).hexdigest()


def count_attempt(sessions: sessionmaker[Session], email: str) -> None:
    """Count the attempt before checking it, so parallel guesses cannot slip through."""
    now, key = datetime.now(UTC), _key(email)
    with transaction(sessions) as session:
        session.execute(
            delete(SignInThrottle).where(SignInThrottle.last_attempt_at < now - FORGET_AFTER)
        )
        session.execute(
            insert(SignInThrottle).values(id=key, last_attempt_at=now).on_conflict_do_nothing()
        )
        row = session.scalars(
            select(SignInThrottle).where(SignInThrottle.id == key).with_for_update()
        ).one()
        if row.paused_until is not None and row.paused_until > now:
            minutes = math.ceil((row.paused_until - now).total_seconds() / 60)
            raise ApiError(
                429,
                "SIGN_IN_PAUSED",
                "Too many attempts. Try again in "
                + ("1 minute." if minutes == 1 else f"{minutes} minutes."),
            )
        row.attempts += 1
        row.last_attempt_at = now
        if row.attempts >= FREE_ATTEMPTS:
            doublings = min(row.attempts - FREE_ATTEMPTS, 10)
            row.paused_until = now + min(FIRST_PAUSE * 2**doublings, LONGEST_PAUSE)
        if row.attempts == FREE_ATTEMPTS:
            user = session.scalar(select(User).where(User.email == email))
            if user is not None:
                record_audit(session, user, "Sign-in paused after repeated attempts", user.id)


def clear_attempts(session: Session, email: str) -> None:
    session.execute(delete(SignInThrottle).where(SignInThrottle.id == _key(email)))
