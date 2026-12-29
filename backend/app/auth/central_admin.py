"""Server command that creates the central administrator, or resets a forgotten password.

It is the only way to gain the central administrator role, so it needs access to the server.
"""

import argparse
import getpass
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api import ApiError
from app.audit import record_audit
from app.auth.passwords import check_new_password, hash_password
from app.auth.sessions import end_sessions
from app.auth.throttle import clear_attempts
from app.db import create_db_engine, session_factory
from app.models import User


def save_central_admin(
    session: Session, *, email: str, name: str | None, password: str, reset: bool = False
) -> str:
    """Return what was done. The caller owns the transaction."""
    email = email.strip().lower()
    check_new_password(password, name=name or "", email=email)
    users = session.scalars(select(User).order_by(User.id).with_for_update()).all()
    current = next((u for u in users if u.is_central_admin), None)
    user = next((u for u in users if u.email == email), None)
    if current is not None and current is not user:
        raise ApiError(409, "CENTRAL_ADMIN_EXISTS", "Another account is the central administrator.")
    if current is not None and not reset:
        raise ApiError(
            409, "CENTRAL_ADMIN_EXISTS", "This account exists. Add --reset-password to replace it."
        )
    if current is None and reset:
        raise ApiError(404, "ACCOUNT_NOT_FOUND", "There is no central administrator to reset.")
    if user is None:
        if not name or not name.strip():
            raise ApiError(422, "ACCOUNT_NAME_INVALID", "Give the administrator's --name.")
        user = User(name=name.strip(), email=email, is_tutor=False)
        session.add(user)
    user.is_admin = user.active = user.is_central_admin = True
    user.approval_pending = False
    user.password_hash, user.temporary_password_expires_at = hash_password(password), None
    session.flush()
    end_sessions(session, user.id)
    clear_attempts(session, email)
    action = "Reset central administrator password" if reset else "Set up central administrator"
    record_audit(session, user, action, user.id)
    return "Password reset." if reset else "Central administrator is ready."


def read_password() -> str:
    if not sys.stdin.isatty():
        return sys.stdin.readline().rstrip("\r\n")
    password = getpass.getpass("New password: ")
    if getpass.getpass("Type it again: ") != password:
        raise ApiError(422, "PASSWORD_INVALID", "The passwords do not match.")
    return password


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", help="Needed only when the email has no account yet.")
    parser.add_argument("--reset-password", action="store_true")
    args = parser.parse_args()
    engine = create_db_engine()
    try:
        with session_factory(engine).begin() as session:
            message = save_central_admin(
                session,
                email=args.email,
                name=args.name,
                password=read_password(),
                reset=args.reset_password,
            )
    except ApiError as error:
        raise SystemExit(error.message) from None
    finally:
        engine.dispose()
    print(message)


if __name__ == "__main__":
    main()
