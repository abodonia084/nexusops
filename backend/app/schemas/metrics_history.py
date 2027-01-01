"""Monitoring metric history schemas (Remediation Phase 3)."""
from datetime import datetime
from uuid import UUID

from app.schemas.base import CamelModel


class MetricHistoryPoint(CamelModel):
    id: UUID
    server_id: UUID
    cpu: float
    ram: float
    disk: float
    latency_ms: int
    failure_rate_pct: float
    collected_at: datetime

    @classmethod
    def from_orm_model(cls, row) -> "MetricHistoryPoint":
        return cls(
            id=row.id,
            server_id=row.server_id,
            cpu=row.cpu_usage_pct,
            ram=row.ram_usage_pct,
            disk=row.disk_usage_pct,
            latency_ms=row.latency_ms,
            failure_rate_pct=row.failure_rate_pct,
            collected_at=row.collected_at,
        )


class MetricHistoryResponse(CamelModel):
    server_id: UUID
    points: list[MetricHistoryPoint]
    total: int
