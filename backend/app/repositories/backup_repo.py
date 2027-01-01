"""Data access for backup history (Phase 8)."""
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.backup import BackupItem
from app.repositories.base import BaseRepository


class BackupRepository(BaseRepository[BackupItem]):
    def list_history(
        self, db: Session, application_id: UUID | str | None = None, limit: int = 200
    ) -> list[BackupItem]:
        query = db.query(BackupItem)
        if application_id is not None:
            query = query.filter(BackupItem.application_id == application_id)
        return query.order_by(BackupItem.created_at.desc()).limit(limit).all()

    def get_in_progress_for_app(
        self, db: Session, application_id: UUID | str, *, for_update: bool = False
    ) -> Optional[BackupItem]:
        query = db.query(BackupItem).filter(
            BackupItem.application_id == application_id,
            BackupItem.status == "In Progress",
        )
        if for_update:
            query = query.with_for_update()
        return query.order_by(BackupItem.created_at.desc()).first()

    def list_expired(self, db: Session, *, limit: int = 200) -> list[BackupItem]:
        from datetime import datetime, timezone

        now = datetime.now(timezone.utc)
        return (
            db.query(BackupItem)
            .filter(
                BackupItem.expires_at.isnot(None),
                BackupItem.expires_at <= now,
            )
            .order_by(BackupItem.expires_at.asc())
            .limit(limit)
            .all()
        )


backup_repo = BackupRepository(BackupItem)
