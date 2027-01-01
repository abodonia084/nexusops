"""remediation_phase1_schema

Revision ID: f7a8b9c0d1e2
Revises: 0de0e7b66cbf
Create Date: 2026-06-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "f7a8b9c0d1e2"
down_revision: Union[str, None] = "0de0e7b66cbf"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "servers",
        sa.Column("ssh_host_key_fingerprint", sa.String(length=255), nullable=True),
    )
    op.add_column("applications", sa.Column("published_port", sa.Integer(), nullable=True))
    op.add_column("applications", sa.Column("container_port", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("applications", "container_port")
    op.drop_column("applications", "published_port")
    op.drop_column("servers", "ssh_host_key_fingerprint")
