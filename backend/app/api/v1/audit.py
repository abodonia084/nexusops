"""Audit log read API (Phase 9 + Remediation Phase 4).

Append-only: no update or delete routes.
"""
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.repositories.audit_repo import audit_repo
from app.schemas.audit import AuditLogListResponse, AuditLogResponse

router = APIRouter(prefix="/audit-logs", tags=["Audit Logs"])


@router.get("", response_model=AuditLogListResponse)
def list_audit_logs(
    query: Optional[str] = Query(None, max_length=200),
    action: Optional[str] = Query(None, max_length=100),
    service: Optional[str] = Query(None, max_length=50),
    from_date: Optional[datetime] = Query(None, alias="fromDate"),
    to_date: Optional[datetime] = Query(None, alias="toDate"),
    sort_by: str = Query("timestamp", alias="sortBy", pattern="^(timestamp|action|username|resource)$"),
    sort_dir: str = Query("desc", alias="sortDir", pattern="^(asc|desc)$"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> AuditLogListResponse:
    from app.repositories.audit_repo import AUDIT_SERVICES

    if service and service not in AUDIT_SERVICES:
        service = None

    logs, total = audit_repo.search(
        db,
        query=query,
        action=action,
        service=service,
        from_date=from_date,
        to_date=to_date,
        sort_by=sort_by,
        sort_dir=sort_dir,
        skip=offset,
        limit=limit,
    )
    return AuditLogListResponse(
        logs=[AuditLogResponse.from_orm_model(log) for log in logs],
        total=total,
        actions=audit_repo.list_distinct_actions(db),
        services=AUDIT_SERVICES,
    )
