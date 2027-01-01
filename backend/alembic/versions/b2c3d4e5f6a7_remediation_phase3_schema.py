"""remediation_phase3_schema

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-06-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"),
    )

    op.create_table(
        "server_metrics_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("server_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("cpu_usage_pct", sa.Float(), nullable=False),
        sa.Column("ram_usage_pct", sa.Float(), nullable=False),
        sa.Column("disk_usage_pct", sa.Float(), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failure_rate_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column(
            "collected_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], ondelete="CASCADE"),
    )
    op.create_index(
        "ix_server_metrics_history_server_collected",
        "server_metrics_history",
        ["server_id", "collected_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_server_metrics_history_server_collected", "server_metrics_history")
    op.drop_table("server_metrics_history")
    op.drop_column("users", "token_version")
