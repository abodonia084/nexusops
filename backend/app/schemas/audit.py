from datetime import datetime
from typing import Optional
from uuid import UUID

from app.schemas.base import CamelModel


class AuditLogResponse(CamelModel):
    id: UUID
    user_id: str
    username: str
    role: str
    action: str
    resource: str
    details: Optional[str] = None
    ip_address: str
    timestamp: datetime

    @classmethod
    def from_orm_model(cls, log) -> "AuditLogResponse":
        return cls(
            id=log.id,
            user_id=log.user_id,
            username=log.username,
            role=log.role,
            action=log.action,
            resource=log.resource,
            details=log.details,
            ip_address=log.ip_address,
            timestamp=log.created_at,
        )


class AuditLogListResponse(CamelModel):
    logs: list[AuditLogResponse]
    total: int
    actions: list[str] = []
    services: list[str] = []
