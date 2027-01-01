"""remediation_phase2_schema

Revision ID: a1b2c3d4e5f6
Revises: f7a8b9c0d1e2
Create Date: 2026-06-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "f7a8b9c0d1e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "backups",
        sa.Column("server_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "backups",
        sa.Column("artifact_path", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "backups",
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_backups_server_id",
        "backups",
        "servers",
        ["server_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "deployments",
        sa.Column("log_text", sa.Text(), nullable=False, server_default=""),
    )

    op.create_table(
        "alert_breach_states",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("rule_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("resource", sa.String(length=255), nullable=False),
        sa.Column("breach_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["rule_id"], ["alert_rules.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("rule_id", "resource", name="uq_alert_breach_rule_resource"),
    )


def downgrade() -> None:
    op.drop_table("alert_breach_states")
    op.drop_column("deployments", "log_text")
    op.drop_constraint("fk_backups_server_id", "backups", type_="foreignkey")
    op.drop_column("backups", "expires_at")
    op.drop_column("backups", "artifact_path")
    op.drop_column("backups", "server_id")
