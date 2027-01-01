"""Monitoring router (Phase 7).

Live host metrics collection + alert evaluation on refresh.

RBAC:
    overview (cached DB metrics) ........ all roles
    collect (SSH + evaluate alerts) ..... Admin / DevOps
"""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.audit import AuditLog
from app.models.user import User
from app.repositories.alert_repo import alert_incident_repo
from app.repositories.metrics_history_repo import list_for_server, record_snapshot
from app.repositories.server_repo import server_repo
from app.schemas.metrics_history import MetricHistoryPoint, MetricHistoryResponse
from app.schemas.monitoring import MetricsCollectResponse, MonitoringOverviewResponse, ServerMetricSnapshot
from app.schemas.server import ServerMetrics
from app.services import alert_engine
from app.services.metrics_service import MetricsServiceError, collect_host_metrics
from app.services.ssh_client import HostKeyMismatchError

router = APIRouter(prefix="/monitoring", tags=["Monitoring"])


def _audit(
    db: Session,
    *,
    user: User,
    action: str,
    resource: str,
    details: str,
    ip_address: str,
) -> None:
    db.add(
        AuditLog(
            user_id=str(user.id),
            username=user.email,
            role=user.role,
            action=action,
            resource=resource,
            details=details,
            ip_address=ip_address,
        )
    )
    db.commit()


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _derive_status(cpu: float, ram: float, disk: float) -> str:
    if max(cpu, ram, disk) >= 90:
        return "Critical"
    if max(cpu, ram, disk) >= 75:
        return "Warning"
    return "Healthy"


def _snapshot_from_server(db: Session, server) -> ServerMetricSnapshot:
    failure_rate = alert_engine.compute_failure_rate_pct(db, server.id)
    return ServerMetricSnapshot(
        server_id=server.id,
        server_name=server.name,
        hostname=server.hostname,
        environment=server.environment,
        status=server.status,
        metrics=ServerMetrics(
            cpu=server.cpu_usage_pct or 0.0,
            ram=server.ram_usage_pct or 0.0,
            disk=server.disk_usage_pct or 0.0,
            uptime=server.uptime or "Offline",
            docker_status=server.docker_status or "Not Installed",
        ),
        latency_ms=0,
        failure_rate_pct=failure_rate,
        collected_at=None,
    )


@router.get("/overview", response_model=MonitoringOverviewResponse)
def monitoring_overview(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> MonitoringOverviewResponse:
    servers = server_repo.list(db, limit=500)
    snapshots = [_snapshot_from_server(db, s) for s in servers]

    if snapshots:
        aggregate_cpu = round(sum(s.metrics.cpu for s in snapshots) / len(snapshots), 1)
        aggregate_ram = round(sum(s.metrics.ram for s in snapshots) / len(snapshots), 1)
        aggregate_disk = round(sum(s.metrics.disk for s in snapshots) / len(snapshots), 1)
    else:
        aggregate_cpu = aggregate_ram = aggregate_disk = 0.0

    return MonitoringOverviewResponse(
        servers=snapshots,
        aggregate_cpu=aggregate_cpu,
        aggregate_ram=aggregate_ram,
        aggregate_disk=aggregate_disk,
        open_incidents=alert_incident_repo.count_open(db),
    )


@router.post("/servers/{server_id}/collect", response_model=MetricsCollectResponse)
def collect_server_metrics(
    server_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> MetricsCollectResponse:
    server = server_repo.get(db, server_id)
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found.")

    try:
        live = collect_host_metrics(
            ip_address=server.ip_address,
            port=server.ssh_port,
            username=server.ssh_username,
            encrypted_key=server.ssh_encrypted_key,
            expected_fingerprint=server.ssh_host_key_fingerprint,
        )
    except HostKeyMismatchError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except MetricsServiceError as exc:
        code = status.HTTP_504_GATEWAY_TIMEOUT if exc.timeout else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(status_code=code, detail=str(exc)) from exc

    docker_status = "Installed" if live.docker_installed else "Not Installed"
    new_status = _derive_status(live.cpu, live.ram, live.disk)

    server_repo.update(
        db,
        server,
        {
            "cpu_usage_pct": live.cpu,
            "ram_usage_pct": live.ram,
            "disk_usage_pct": live.disk,
            "uptime": live.uptime,
            "docker_status": docker_status,
            "status": new_status,
            **(
                {"ssh_host_key_fingerprint": live.host_key_fingerprint}
                if live.host_key_fingerprint and not server.ssh_host_key_fingerprint
                else {}
            ),
        },
    )

    failure_rate = alert_engine.compute_failure_rate_pct(db, server.id)
    created = alert_engine.evaluate_server_alerts(db, server, live)

    record_snapshot(
        db,
        server_id=server.id,
        cpu=live.cpu,
        ram=live.ram,
        disk=live.disk,
        latency_ms=live.latency_ms,
        failure_rate_pct=failure_rate,
    )

    _audit(
        db,
        user=current_user,
        action="COLLECT_SERVER_METRICS",
        resource=f"Server: {server.name}",
        details=(
            f"Live metrics CPU={live.cpu}% RAM={live.ram}% Disk={live.disk}%. "
            f"Incidents created: {len(created)}."
        ),
        ip_address=_client_ip(request),
    )

    return MetricsCollectResponse(
        server_id=server.id,
        metrics=ServerMetrics(
            cpu=live.cpu,
            ram=live.ram,
            disk=live.disk,
            uptime=live.uptime,
            docker_status=docker_status,
        ),
        latency_ms=live.latency_ms,
        failure_rate_pct=failure_rate,
        incidents_created=len(created),
        message=f"Metrics collected for {server.name}.",
    )


@router.get("/servers/{server_id}/metrics/history", response_model=MetricHistoryResponse)
def metrics_history(
    server_id: UUID,
    hours: int = Query(24, ge=1, le=168),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> MetricHistoryResponse:
    server = server_repo.get(db, server_id)
    if server is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found.")
    rows = list_for_server(db, server_id, hours=hours)
    points = [MetricHistoryPoint.from_orm_model(row) for row in rows]
    return MetricHistoryResponse(server_id=server_id, points=points, total=len(points))
