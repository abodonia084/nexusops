from app.schemas.alert import AlertIncidentResponse
from app.schemas.audit import AuditLogResponse
from app.schemas.base import CamelModel
from app.schemas.deployment import DeploymentResponse
from app.schemas.server import ServerResponse


class DashboardCounts(CamelModel):
    total_servers: int = 0
    healthy_servers: int = 0
    critical_servers: int = 0
    total_applications: int = 0
    running_deployments: int = 0
    successful_deployments: int = 0
    total_deployments: int = 0
    open_incidents: int = 0


class DashboardSummaryResponse(CamelModel):
    counts: DashboardCounts
    aggregate_cpu: float = 0.0
    aggregate_ram: float = 0.0
    aggregate_disk: float = 0.0
    servers: list[ServerResponse]
    recent_deployments: list[DeploymentResponse]
    active_incidents: list[AlertIncidentResponse]
    recent_audit_logs: list[AuditLogResponse]
