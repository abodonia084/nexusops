from uuid import UUID

from pydantic import Field

from app.schemas.base import CamelModel
from app.schemas.server import ServerMetrics


class ServerMetricSnapshot(CamelModel):
    server_id: UUID
    server_name: str
    hostname: str
    environment: str
    status: str
    metrics: ServerMetrics
    latency_ms: int = 0
    failure_rate_pct: float = 0.0
    collected_at: str | None = None


class MonitoringOverviewResponse(CamelModel):
    servers: list[ServerMetricSnapshot]
    aggregate_cpu: float = 0.0
    aggregate_ram: float = 0.0
    aggregate_disk: float = 0.0
    open_incidents: int = 0


class MetricsCollectResponse(CamelModel):
    server_id: UUID
    metrics: ServerMetrics
    latency_ms: int
    failure_rate_pct: float
    incidents_created: int
    message: str
