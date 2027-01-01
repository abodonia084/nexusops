"""Data access for immutable audit log rows (Phase 9)."""
from datetime import datetime

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.repositories.base import BaseRepository

AUDIT_SERVICES = [
    "Auth",
    "Servers",
    "Applications",
    "Docker",
    "Deployments",
    "Backups",
    "Users",
    "Alerts",
]

SERVICE_RESOURCE_PREFIXES: dict[str, list[str]] = {
    "Auth": ["auth"],
    "Servers": ["Server:"],
    "Applications": ["Application:", "App:"],
    "Docker": ["Container:", "Image:"],
    "Deployments": ["Deployment:"],
    "Backups": ["Backup:"],
    "Users": ["User:"],
    "Alerts": ["Rule:", "Incident:"],
}

SORT_COLUMNS = {
    "timestamp": AuditLog.created_at,
    "action": AuditLog.action,
    "username": AuditLog.username,
    "resource": AuditLog.resource,
}


def _service_filter(service: str):
    prefixes = SERVICE_RESOURCE_PREFIXES.get(service)
    if not prefixes:
        return None
    if service == "Auth":
        return or_(
            AuditLog.resource.ilike("auth"),
            AuditLog.resource.ilike("Auth"),
        )
    return or_(*[AuditLog.resource.ilike(f"{prefix}%") for prefix in prefixes])


class AuditLogRepository(BaseRepository[AuditLog]):
    def search(
        self,
        db: Session,
        *,
        query: str | None = None,
        action: str | None = None,
        service: str | None = None,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
        sort_by: str = "timestamp",
        sort_dir: str = "desc",
        skip: int = 0,
        limit: int = 50,
    ) -> tuple[list[AuditLog], int]:
        q = db.query(AuditLog)
        if action:
            q = q.filter(AuditLog.action == action)
        if service:
            service_clause = _service_filter(service)
            if service_clause is not None:
                q = q.filter(service_clause)
        if from_date is not None:
            q = q.filter(AuditLog.created_at >= from_date)
        if to_date is not None:
            q = q.filter(AuditLog.created_at <= to_date)
        if query and query.strip():
            pattern = f"%{query.strip()}%"
            q = q.filter(
                or_(
                    AuditLog.action.ilike(pattern),
                    AuditLog.resource.ilike(pattern),
                    AuditLog.details.ilike(pattern),
                    AuditLog.username.ilike(pattern),
                )
            )
        total = q.count()

        sort_column = SORT_COLUMNS.get(sort_by, AuditLog.created_at)
        if sort_dir.lower() == "asc":
            order = sort_column.asc()
        else:
            order = sort_column.desc()

        logs = q.order_by(order).offset(skip).limit(limit).all()
        return logs, total

    def list_recent(self, db: Session, limit: int = 5) -> list[AuditLog]:
        return (
            db.query(AuditLog)
            .order_by(AuditLog.created_at.desc())
            .limit(limit)
            .all()
        )

    def list_distinct_actions(self, db: Session) -> list[str]:
        rows = (
            db.query(AuditLog.action)
            .distinct()
            .order_by(AuditLog.action.asc())
            .all()
        )
        return [row[0] for row in rows]


audit_repo = AuditLogRepository(AuditLog)
