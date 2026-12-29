"""Sign in and out, change a password and request an account."""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.audit import record_audit
from app.auth.passwords import (
    check_new_password,
    hash_password,
    needs_rehash,
    verify_password,
)
from app.auth.schemas import (
    PasswordChange,
    RegistrationRequest,
    SignedInAccount,
    SignInRequest,
)
from app.auth.sessions import end_session, end_sessions, start_session
from app.auth.throttle import clear_attempts, count_attempt
from app.db import new_id
from app.models import User
from app.transactions import transaction

MAX_PENDING_REQUESTS = 100


def _account(user: User) -> SignedInAccount:
    return SignedInAccount(
        id=user.id,
        name=user.name,
        email=user.email,
        roles=(["tutor"] if user.is_tutor else []) + (["admin"] if user.is_admin else []),
        must_change_password=user.temporary_password_expires_at is not None,
    )


def _incorrect() -> ApiError:
    # One message for every rejected sign-in, so it never reveals which part was wrong.
    return ApiError(401, "SIGN_IN_INCORRECT", "The email or password is incorrect.")


def _refusal(user: User) -> ApiError | None:
    """Explain the account's state, only to someone who has just proved they know its password."""
    if user.approval_pending:
        return ApiError(
            403, "ACCOUNT_PENDING", "Your request is waiting for an administrator's approval."
        )
    if not user.active:
        return ApiError(
            403,
            "ACCOUNT_INACTIVE",
            "This account has been deactivated. Contact your administrator.",
        )
    expiry = user.temporary_password_expires_at
    if expiry is not None and expiry <= datetime.now(UTC):
        return ApiError(
            403,
            "TEMPORARY_PASSWORD_EXPIRED",
            "This temporary password has expired. Ask your administrator for a new one.",
        )
    return None


def sign_in(
    sessions: sessionmaker[Session], request: SignInRequest, previous_token: str | None
) -> tuple[SignedInAccount, str]:
    email = request.email.strip().lower()
    count_attempt(sessions, email)
    with transaction(sessions) as session:
        stored = session.scalar(select(User.password_hash).where(User.email == email))
    if not verify_password(stored, request.password):
        raise _incorrect()
    refreshed = hash_password(request.password) if needs_rehash(stored) else stored
    with transaction(sessions) as session:
        user = session.scalar(select(User).where(User.email == email).with_for_update())
        if user is None or user.password_hash != stored:
            raise _incorrect()
        user.password_hash = refreshed
        clear_attempts(session, email)
        # Raised after the commit, so a correct password always clears the attempt count.
        refusal = _refusal(user)
        if refusal is None:
            if previous_token:
                end_session(session, previous_token)
            token = start_session(session, user)
            record_audit(session, user, "Sign in", user.id)
            account = _account(user)
    if refusal is not None:
        raise refusal
    return account, token


def sign_out(sessions: sessionmaker[Session], token: str) -> None:
    with transaction(sessions) as session:
        user_id = end_session(session, token)
        user = session.get(User, user_id) if user_id else None
        if user is not None:
            record_audit(session, user, "Sign out", user.id)


def signed_in_account(sessions: sessionmaker[Session], user_id: str) -> SignedInAccount:
    with transaction(sessions) as session:
        return _account(session.get_one(User, user_id))


def change_password(
    sessions: sessionmaker[Session], user_id: str, request: PasswordChange
) -> tuple[SignedInAccount, str]:
    """Every session ends, including this one, which continues under a new cookie."""
    with transaction(sessions) as session:
        user = session.get_one(User, user_id)
        name, email, stored = user.name, user.email, user.password_hash
    count_attempt(sessions, email)
    if not verify_password(stored, request.current_password):
        raise ApiError(422, "CURRENT_PASSWORD_INCORRECT", "Your current password is incorrect.")
    if request.new_password == request.current_password:
        raise ApiError(422, "PASSWORD_INVALID", "Choose a different new password.")
    check_new_password(request.new_password, name=name, email=email)
    replacement = hash_password(request.new_password)
    with transaction(sessions) as session:
        user = session.get_one(User, user_id, with_for_update=True)
        if not user.active or user.password_hash != stored:
            raise ApiError(409, "PASSWORD_CHANGED", "Your account has changed. Sign in again.")
        user.password_hash, user.temporary_password_expires_at = replacement, None
        clear_attempts(session, email)
        end_sessions(session, user.id)
        token = start_session(session, user)
        record_audit(session, user, "Change password", user.id)
        return _account(user), token


def request_account(sessions: sessionmaker[Session], request: RegistrationRequest) -> None:
    """Save a request for an administrator. The reply is the same if the email is already known."""
    name, email = request.name.strip(), request.email.strip().lower()
    if not name or not name.isprintable():
        raise ApiError(422, "ACCOUNT_NAME_INVALID", "Enter your name.")
    check_new_password(request.password, name=name, email=email)
    password_hash = hash_password(request.password)
    with transaction(sessions) as session:
        waiting = session.scalar(
            select(func.count()).select_from(User).where(User.approval_pending)
        )
        if waiting >= MAX_PENDING_REQUESTS:
            raise ApiError(
                503,
                "REGISTRATION_FULL",
                "New requests are paused. Contact your administrator.",
            )
        created = session.scalar(
            insert(User)
            .values(
                id=new_id(),
                name=name,
                email=email,
                password_hash=password_hash,
                is_tutor=True,
                can_publish_criteria=True,
                active=False,
                approval_pending=True,
            )
            .on_conflict_do_nothing(index_elements=[User.email])
            .returning(User)
        )
        if created is not None:
            record_audit(session, created, "Request account", created.id)
