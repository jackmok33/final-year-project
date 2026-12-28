"""Add password sign-in, account requests, one central administrator and browser sessions."""

import sqlalchemy as sa

from alembic import op

revision = "20261228_0007"
down_revision = "20261227_0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("password_hash", sa.Text(), nullable=True))
    op.add_column(
        "users",
        sa.Column("temporary_password_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    for name in ("approval_pending", "is_central_admin"):
        op.add_column(
            "users",
            sa.Column(name, sa.Boolean(), server_default=sa.text("false"), nullable=False),
        )
    op.create_check_constraint(
        op.f("ck_users_pending_inactive"), "users", "NOT (approval_pending AND active)"
    )
    op.create_check_constraint(
        op.f("ck_users_central_admin_active"),
        "users",
        "NOT is_central_admin OR (is_admin AND active)",
    )
    op.create_index(
        "uq_users_central_admin",
        "users",
        ["is_central_admin"],
        unique=True,
        postgresql_where=sa.text("is_central_admin"),
    )
    op.create_table(
        "user_sessions",
        sa.Column("id", sa.String(64), nullable=False),
        sa.Column("user_id", sa.String(200), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_user_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_sessions")),
    )
    op.create_index(op.f("ix_user_sessions_user_id"), "user_sessions", ["user_id"])
    op.create_table(
        "sign_in_throttles",
        sa.Column("id", sa.String(64), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("paused_until", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sign_in_throttles")),
    )


def downgrade():
    bind = op.get_bind()
    if bind.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM users WHERE approval_pending)")):
        raise RuntimeError("Approve or reject waiting account requests before downgrading.")
    if bind.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM users WHERE password_hash IS NOT NULL)")):
        raise RuntimeError("Downgrading would delete saved passwords. Clear them explicitly first.")
    op.drop_table("sign_in_throttles")
    op.drop_table("user_sessions")
    op.drop_index("uq_users_central_admin", table_name="users")
    op.drop_constraint(op.f("ck_users_central_admin_active"), "users")
    op.drop_constraint(op.f("ck_users_pending_inactive"), "users")
    for name in (
        "is_central_admin",
        "approval_pending",
        "temporary_password_expires_at",
        "password_hash",
    ):
        op.drop_column("users", name)
