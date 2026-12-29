"""Database checks for active accounts and owned records, with transaction row locks."""

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.api import ApiError
from app.models import Application, Programme, User


def _share(session: Session, statement: Select, *tables) -> Select:
    """Hold rows still while a save depends on them. Read-only transactions take no locks."""
    if session.info.get("read_only"):
        return statement
    return statement.with_for_update(read=True, of=tables or None)


def _change(statement: Select) -> Select:
    """Lock a row for a save, and reread it: another save may have finished during the wait."""
    return statement.with_for_update().execution_options(populate_existing=True)


def active_account(
    session: Session, subject: str, *, tutor: bool = False, write: bool = False
) -> User:
    statement = select(User).where(User.id == subject)
    user = session.scalar(_change(statement) if write else _share(session, statement))
    if user is None or not user.active:
        raise ApiError(403, "ACCOUNT_INACTIVE", "An active account is required.")
    if tutor and not user.is_tutor:
        raise ApiError(403, "ACCESS_DENIED", "This account cannot perform that operation.")
    return user


def owned_programme(
    session: Session, actor: User, programme_id: str, *, write: bool = False
) -> Programme:
    if not actor.is_tutor:
        raise ApiError(403, "ACCESS_DENIED", "Tutor access is required.")
    statement = select(Programme).where(
        Programme.id == programme_id, Programme.created_by == actor.id
    )
    row = session.scalar(_change(statement) if write else _share(session, statement))
    if row is None:
        raise ApiError(404, "PROGRAMME_NOT_FOUND", "Programme not found.")
    return row


def owned_application(
    session: Session, user_id: str, application_id: str, *, write: bool = False
) -> Application:
    statement = (
        select(Application)
        .join(Programme, Programme.id == Application.programme_id)
        .where(Application.id == application_id, Programme.created_by == user_id)
    )
    locked = [Programme] if write else [Programme, Application]
    application = session.scalar(_share(session, statement, *locked))
    if application is not None and write:
        application = session.scalar(
            _change(
                select(Application).where(
                    Application.id == application_id,
                    Application.programme_id == application.programme_id,
                )
            )
        )
    if application is None:
        # Missing and inaccessible objects have the same response.
        raise ApiError(404, "APPLICATION_NOT_FOUND", "Application not found.")
    return application
