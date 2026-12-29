"""PostgreSQL tests that migrations round-trip and match the SQLAlchemy models."""

import pytest
from sqlalchemy import DateTime, String, inspect, text
from sqlalchemy.dialects.postgresql import BYTEA

from alembic import command
from app.db import Base

pytestmark = pytest.mark.postgres
DOMAIN_TABLES = {
    "users",
    "programmes",
    "programme_memberships",
    "applications",
    "documents",
    "upload_batches",
    "rubrics",
    "audit_events",
    "english_test_checks",
    "assessment_jobs",
    "user_sessions",
    "sign_in_throttles",
}
DIGEST_KEYS = {("user_sessions", "id"), ("sign_in_throttles", "id")}
# Times that the application sets itself.
EXPLICIT_TIMES = {
    ("users", "temporary_password_expires_at"),
    ("user_sessions", "last_used_at"),
    ("user_sessions", "expires_at"),
    ("sign_in_throttles", "last_attempt_at"),
}


def test_migration_downgrade_upgrade_and_model_consistency(db_engine, migration_config):
    command.downgrade(migration_config, "base")
    assert set(inspect(db_engine).get_table_names()) == {"alembic_version"}
    command.upgrade(migration_config, "head")
    assert set(inspect(db_engine).get_table_names()) == DOMAIN_TABLES | {"alembic_version"}
    command.check(migration_config)
    with db_engine.connect() as connection:
        assert connection.scalar(text("SELECT version_num FROM alembic_version")) == "20261229_0008"


def test_column_types_nullability_and_defaults(db_engine):
    inspector = inspect(db_engine)
    for table in DOMAIN_TABLES:
        columns = {column["name"]: column for column in inspector.get_columns(table)}
        assert set(columns) == set(Base.metadata.tables[table].columns.keys())
        for name, column in columns.items():
            assert column["nullable"] == (
                (table, name)
                in {
                    ("users", "password_hash"),
                    ("users", "temporary_password_expires_at"),
                    ("sign_in_throttles", "paused_until"),
                    ("programmes", "created_by"),
                    ("programmes", "active_rubric_id"),
                    ("applications", "batch_id"),
                    ("applications", "fixture"),
                    ("upload_batches", "uploaded_by"),
                    ("english_test_checks", "lease_until"),
                    ("english_test_checks", "result"),
                    ("english_test_checks", "error"),
                    ("assessment_jobs", "lease_until"),
                    ("assessment_jobs", "model_calls"),
                }
            )
            if name == "id" or name.endswith("_id") or name == "created_by":
                assert isinstance(column["type"], String) and column["type"].length == (
                    64 if (table, name) in DIGEST_KEYS else 200
                )
            if name.endswith("_at"):
                assert isinstance(column["type"], DateTime) and column["type"].timezone
                expected = None if (table, name) in EXPLICIT_TIMES else "now()"
                assert column["default"] == expected
    documents = {column["name"]: column for column in inspector.get_columns("documents")}
    assert isinstance(documents["pdf_bytes"]["type"], BYTEA)
    assert documents["sha256"]["type"].length == 64
    assert inspector.get_pk_constraint("programme_memberships")["constrained_columns"] == [
        "user_id",
        "programme_id",
    ]


def test_foreign_key_lookup_indexes_and_delete_rules(db_engine):
    inspector = inspect(db_engine)
    expected_actions = {
        ("user_sessions", "user_id"): "CASCADE",
        ("programmes", "created_by"): "RESTRICT",
        ("programme_memberships", "user_id"): "CASCADE",
        ("programme_memberships", "programme_id"): "CASCADE",
        ("applications", "programme_id"): "CASCADE",
        ("applications", "created_by"): "RESTRICT",
        ("documents", "application_id"): "CASCADE",
        ("programmes", "active_rubric_id"): "SET NULL",
        ("applications", "batch_id"): "SET NULL",
        ("upload_batches", "programme_id"): "CASCADE",
        ("upload_batches", "uploaded_by"): "RESTRICT",
        ("rubrics", "programme_id"): "CASCADE",
        ("english_test_checks", "application_id"): "CASCADE",
        ("english_test_checks", "document_id"): "CASCADE",
        ("english_test_checks", "requested_by"): "RESTRICT",
        ("assessment_jobs", "application_id"): "CASCADE",
        ("assessment_jobs", "requested_by"): "RESTRICT",
    }
    for table in DOMAIN_TABLES:
        indexes = inspector.get_indexes(table)
        leading_columns = {index["column_names"][0] for index in indexes}
        primary = inspector.get_pk_constraint(table)["constrained_columns"]
        if primary:
            leading_columns.add(primary[0])
        for foreign_key in inspector.get_foreign_keys(table):
            column = foreign_key["constrained_columns"][0]
            assert column in leading_columns
            assert foreign_key["options"]["ondelete"] == expected_actions[(table, column)]
    code_index = next(
        index
        for index in inspector.get_indexes("programmes")
        if index["name"] == "uq_programmes_code_lower"
    )
    assert code_index["unique"]
    assert "lower" in code_index["expressions"][0]
