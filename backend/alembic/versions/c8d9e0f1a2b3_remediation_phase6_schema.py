"""Remediation Phase 6 — offsite backup URI column.

Revision ID: c8d9e0f1a2b3
Revises: b2c3d4e5f6a7
Create Date: 2026-06-21
"""
from alembic import op
import sqlalchemy as sa

revision = "c8d9e0f1a2b3"
down_revision = "b2c3d4e5f6a7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("backups", sa.Column("offsite_uri", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("backups", "offsite_uri")
