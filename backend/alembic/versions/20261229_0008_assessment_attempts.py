"""Count how often a worker has started each assessment; earlier jobs start from zero."""

import sqlalchemy as sa

from alembic import op

revision = "20261229_0008"
down_revision = "20261228_0007"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "assessment_jobs",
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )


def downgrade():
    op.drop_column("assessment_jobs", "attempts")
