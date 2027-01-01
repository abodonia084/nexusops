"""local_first_deploy_schema

Revision ID: d1e2f3a4b5c6
Revises: c8d9e0f1a2b3
Create Date: 2026-06-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "d1e2f3a4b5c6"
down_revision: Union[str, None] = "c8d9e0f1a2b3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "applications",
        sa.Column(
            "deploy_strategy",
            sa.String(length=50),
            nullable=False,
            server_default="local_build_artifact",
        ),
    )
    op.add_column(
        "applications",
        sa.Column("compose_config", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "applications",
        sa.Column("artifact_config", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.alter_column("applications", "deploy_strategy", server_default=None)


def downgrade() -> None:
    op.drop_column("applications", "artifact_config")
    op.drop_column("applications", "compose_config")
    op.drop_column("applications", "deploy_strategy")
