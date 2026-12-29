"""CLI-only browser-test setup. Always refuses the development database."""

import argparse
import os

from alembic.config import Config
from sqlalchemy import select, text

from alembic import command
from app.auth.passwords import hash_password
from app.db import create_db_engine, get_database_url, session_factory
from app.import_browser import import_browser_backup
from app.models import User
from app.settings import BACKEND_DIR
from tests.database_safety import require_test_database
from tests.inference_fakes import SETTINGS


def account_password(user_id):
    """Matches accountPassword() in frontend/e2e/helpers/server.ts. Synthetic accounts only."""
    return f"synthetic browser test {user_id}"


def issue_passwords(engine):
    with session_factory(engine).begin() as session:
        for user in session.scalars(select(User)):
            user.password_hash = hash_password(account_password(user.id))
            user.is_central_admin = user.id == "admin-a"


def prepare(backup):
    target = require_test_database(get_database_url("TEST_DATABASE_URL"), get_database_url())
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.attributes["database_url"] = target
    command.upgrade(config, "head")
    engine = create_db_engine(target)
    try:
        with engine.begin() as connection:
            assert connection.scalar(text("SELECT current_database()")) == target.database
            connection.execute(
                text(
                    "TRUNCATE assessment_jobs, english_test_checks, documents, applications, "
                    "upload_batches, "
                    "rubrics, programme_memberships, programmes, users, audit_events, "
                    "user_sessions, sign_in_throttles"
                )
            )
        result = import_browser_backup(backup, engine)
        issue_passwords(engine)
        return result
    finally:
        engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backup", required=True)
    parser.add_argument("--serve", action="store_true")
    parser.add_argument(
        "--ai", action="store_true", help="Queue AI assessments; the API never contacts a model."
    )
    args = parser.parse_args()
    prepare(args.backup)
    if args.serve:
        import sys

        env = os.environ.copy()
        env["DATABASE_URL"] = get_database_url("TEST_DATABASE_URL").render_as_string(
            hide_password=False
        )
        for name in (
            "QWEN_BASE_URL",
            "QWEN_API_KEY",
            "QWEN_API_KEY_FILE",
            "OPENAI_API_KEY",
            "OPENAI_API_KEY_FILE",
        ):
            env[name] = ""
        env["INFERENCE_PROVIDER"] = "qwen"
        if args.ai:
            env.update(QWEN_BASE_URL=SETTINGS.base_url, QWEN_API_KEY=SETTINGS.api_key)
        env["INFERENCE_PROBE_ENABLED"] = "false"
        os.execve(
            sys.executable,
            [
                sys.executable,
                "-B",
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                "8001",
            ],
            env,
        )
