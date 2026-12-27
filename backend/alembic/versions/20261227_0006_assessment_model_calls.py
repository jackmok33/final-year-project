"""Keep each assessment's model calls beside its job; earlier jobs have none."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "20261227_0006"
down_revision = "20261125_0005"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "assessment_jobs",
        sa.Column("model_calls", postgresql.JSONB(none_as_null=True), nullable=True),
    )


def downgrade():
    bind = op.get_bind()
    if bind.scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM assessment_jobs WHERE model_calls IS NOT NULL)")
    ):
        raise RuntimeError("Export recorded model calls before downgrading.")
    op.drop_column("assessment_jobs", "model_calls")
