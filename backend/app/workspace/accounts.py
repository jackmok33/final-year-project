"""Administrator control of accounts: requests, roles, status and temporary passwords."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.audit import record_audit
from app.auth.passwords import TEMPORARY_PASSWORD_HOURS, hash_password, temporary_password
from app.auth.permissions import active_account
from app.auth.sessions import end_sessions
from app.models import User
from app.transactions import read_transaction, transaction
from app.workspace.schemas import AccountUpdate


def _lock_accounts(session: Session, subject: str, account_id: str | None):
    """Lock every account in one order, so two administrators' changes cannot cross."""
    users = session.scalars(select(User).order_by(User.id).with_for_update()).all()
    actor = next((u for u in users if u.id == subject), None)
    if actor is None or not actor.active or not actor.is_admin:
        raise ApiError(403, "ACCESS_DENIED", "Administrator access is required.")
    target = next((u for u in users if u.id == account_id), None)
    if account_id and target is None:
        raise ApiError(404, "ACCOUNT_NOT_FOUND", "Account not found.")
    return users, actor, target


def _require_central_admin(actor: User) -> None:
    if not actor.is_central_admin:
        raise ApiError(
            403,
            "CENTRAL_ADMIN_REQUIRED",
            "Only the central administrator can manage administrator accounts.",
        )


def _require_administrator(sessions: sessionmaker[Session], subject: str) -> None:
    with read_transaction(sessions) as session:
        if not active_account(session, subject).is_admin:
            raise ApiError(403, "ACCESS_DENIED", "Administrator access is required.")


def _new_temporary_password(sessions: sessionmaker[Session], subject: str) -> tuple[str, str]:
    # Hashing is slow by design: check permission first, and never hash while accounts are locked.
    _require_administrator(sessions, subject)
    password = temporary_password()
    return password, hash_password(password)


def _set_temporary_password(user: User, password_hash: str) -> None:
    user.password_hash = password_hash
    user.temporary_password_expires_at = datetime.now(UTC) + timedelta(
        hours=TEMPORARY_PASSWORD_HOURS
    )


def save_account(
    sessions: sessionmaker[Session], subject: str, account_id: str | None, draft: AccountUpdate
) -> dict:
    password = password_hash = None
    if account_id is None:
        password, password_hash = _new_temporary_password(sessions, subject)
    with transaction(sessions) as session:
        users, actor, target = _lock_accounts(session, subject, account_id)
        if target and target.approval_pending:
            raise ApiError(
                409, "ACCOUNT_PENDING", "Approve or reject this request before editing it."
            )
        if "admin" in draft.roles or (target and target.is_admin):
            _require_central_admin(actor)
        if target and target.is_central_admin and (not draft.active or "admin" not in draft.roles):
            raise ApiError(
                409,
                "CENTRAL_ADMIN_PROTECTED",
                "The central administrator must stay active and keep the administrator role.",
            )
        name, email = draft.name.strip(), draft.email.strip().lower()
        if any(u.email == email and (target is None or u.id != target.id) for u in users):
            raise ApiError(409, "EMAIL_EXISTS", "This email is already assigned to an account.")
        if not name:
            raise ApiError(422, "ACCOUNT_NAME_INVALID", "Enter an account name.")
        if target is None:
            target = User(id=str(uuid4()))
            _set_temporary_password(target, password_hash)
            session.add(target)
        target.name, target.email = name, email
        target.active, target.is_tutor, target.is_admin = (
            draft.active,
            "tutor" in draft.roles,
            "admin" in draft.roles,
        )
        target.can_publish_criteria = target.is_tutor
        if not target.active:
            end_sessions(session, target.id)
        record_audit(session, actor, "Save account and permissions", target.id)
        return {"id": target.id, **({"temporaryPassword": password} if password else {})}


def _pending(target: User) -> User:
    if not target.approval_pending:
        raise ApiError(409, "ACCOUNT_NOT_PENDING", "This request has already been handled.")
    return target


def approve_account(sessions: sessionmaker[Session], subject: str, account_id: str) -> dict:
    with transaction(sessions) as session:
        _, actor, target = _lock_accounts(session, subject, account_id)
        target = _pending(target)
        target.approval_pending, target.active = False, True
        record_audit(session, actor, "Approve account request", target.id)
        return {"id": target.id}


def reject_account(sessions: sessionmaker[Session], subject: str, account_id: str) -> dict:
    """Delete the request with its password. The person may ask again."""
    with transaction(sessions) as session:
        _, actor, target = _lock_accounts(session, subject, account_id)
        session.delete(_pending(target))
        record_audit(session, actor, "Reject account request", account_id)
        return {"id": account_id}


def issue_temporary_password(
    sessions: sessionmaker[Session], subject: str, account_id: str
) -> dict:
    password, password_hash = _new_temporary_password(sessions, subject)
    with transaction(sessions) as session:
        _, actor, target = _lock_accounts(session, subject, account_id)
        if target.approval_pending:
            raise ApiError(409, "ACCOUNT_PENDING", "Approve or reject this request first.")
        if target.id == actor.id:
            raise ApiError(409, "OWN_PASSWORD", "Use Change password for your own account.")
        if target.is_admin:
            _require_central_admin(actor)
        if target.is_central_admin:
            raise ApiError(
                409, "CENTRAL_ADMIN_PROTECTED", "Reset this password with the server command."
            )
        _set_temporary_password(target, password_hash)
        end_sessions(session, target.id)
        record_audit(session, actor, "Issue temporary password", target.id)
        return {"id": target.id, "temporaryPassword": password}
