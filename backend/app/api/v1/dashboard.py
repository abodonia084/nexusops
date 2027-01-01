"""Dashboard aggregation API (Phase 9)."""
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.application import Application
from app.models.deployment import Deployment
from app.models.user import User
from app.repositories.alert_repo import alert_incident_repo
from app.repositories.audit_repo import audit_repo
from app.repositories.deployment_repo import deployment_repo
from app.repositories.server_repo import server_repo
from app.schemas.alert import AlertIncidentResponse
from app.schemas.audit import AuditLogResponse
from app.schemas.dashboard import DashboardCounts, DashboardSummaryResponse
from app.schemas.deployment import DeploymentResponse
from app.schemas.server import ServerResponse

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> DashboardSummaryResponse:
    servers = server_repo.list(db, limit=500)
    application_count = db.query(func.count(Application.id)).scalar() or 0

    deployment_total = db.query(func.count(Deployment.id)).scalar() or 0
    running_deployments = (
        db.query(func.count(Deployment.id))
        .filter(Deployment.status == "Running")
        .scalar()
        or 0
    )
    successful_deployments = (
        db.query(func.count(Deployment.id))
        .filter(Deployment.status == "Success")
        .scalar()
        or 0
    )

    healthy_servers = sum(1 for s in servers if s.status == "Healthy")
    critical_servers = sum(
        1 for s in servers if s.status in {"Critical", "Offline"}
    )

    cpu_values = [s.cpu_usage_pct or 0.0 for s in servers]
    ram_values = [s.ram_usage_pct or 0.0 for s in servers]
    disk_values = [s.disk_usage_pct or 0.0 for s in servers]
    server_count = len(servers) or 1

    recent_deployments = deployment_repo.get_history(db, limit=4)
    active_incidents = alert_incident_repo.list_incidents(
        db, resolved=False, limit=10
    )
    recent_audit_logs = audit_repo.list_recent(db, limit=5)

    return DashboardSummaryResponse(
        counts=DashboardCounts(
            total_servers=len(servers),
            healthy_servers=healthy_servers,
            critical_servers=critical_servers,
            total_applications=application_count,
            running_deployments=running_deployments,
            successful_deployments=successful_deployments,
            total_deployments=deployment_total,
            open_incidents=alert_incident_repo.count_open(db),
        ),
        aggregate_cpu=round(sum(cpu_values) / server_count, 1),
        aggregate_ram=round(sum(ram_values) / server_count, 1),
        aggregate_disk=round(sum(disk_values) / server_count, 1),
        servers=[ServerResponse.from_orm_model(s) for s in servers],
        recent_deployments=[
            DeploymentResponse.from_orm_model(d) for d in recent_deployments
        ],
        active_incidents=[
            AlertIncidentResponse.model_validate(i) for i in active_incidents
        ],
        recent_audit_logs=[
            AuditLogResponse.from_orm_model(log) for log in recent_audit_logs
        ],
    )
