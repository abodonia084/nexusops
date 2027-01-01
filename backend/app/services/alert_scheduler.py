"""Background APScheduler job for periodic alert evaluation (Remediation Phase 2)."""
from __future__ import annotations

import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.config import settings
from app.core.database import SessionLocal
from app.repositories.server_repo import server_repo
from app.services import alert_engine
from app.services.metrics_service import MetricsServiceError, collect_host_metrics
from app.services.ssh_client import HostKeyMismatchError

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


def _derive_status(cpu: float, ram: float, disk: float) -> str:
    if max(cpu, ram, disk) >= 90:
        return "Critical"
    if max(cpu, ram, disk) >= 75:
        return "Warning"
    return "Healthy"


def run_scheduled_alert_evaluation() -> None:
    """Collect live metrics for active servers and evaluate alert rules."""
    db = SessionLocal()
    try:
        servers = server_repo.list(db, limit=500)
        for server in servers:
            if server.status == "Decommissioned":
                continue
            try:
                live = collect_host_metrics(
                    ip_address=server.ip_address,
                    port=server.ssh_port,
                    username=server.ssh_username,
                    encrypted_key=server.ssh_encrypted_key,
                    expected_fingerprint=server.ssh_host_key_fingerprint,
                )
            except (MetricsServiceError, HostKeyMismatchError, OSError, ValueError) as exc:
                logger.warning("Alert scheduler skipped %s: %s", server.name, exc)
                continue
            except Exception as exc:
                logger.warning("Alert scheduler skipped %s: %s", server.name, exc)
                continue

            docker_status = "Installed" if live.docker_installed else "Not Installed"
            server_repo.update(
                db,
                server,
                {
                    "cpu_usage_pct": live.cpu,
                    "ram_usage_pct": live.ram,
                    "disk_usage_pct": live.disk,
                    "uptime": live.uptime,
                    "docker_status": docker_status,
                    "status": _derive_status(live.cpu, live.ram, live.disk),
                    **(
                        {"ssh_host_key_fingerprint": live.host_key_fingerprint}
                        if live.host_key_fingerprint and not server.ssh_host_key_fingerprint
                        else {}
                    ),
                },
            )
            alert_engine.evaluate_server_alerts(db, server, live)
            failure_rate = alert_engine.compute_failure_rate_pct(db, server.id)
            from app.repositories.metrics_history_repo import record_snapshot

            record_snapshot(
                db,
                server_id=server.id,
                cpu=live.cpu,
                ram=live.ram,
                disk=live.disk,
                latency_ms=live.latency_ms,
                failure_rate_pct=failure_rate,
            )
    finally:
        db.close()


def start_alert_scheduler() -> BackgroundScheduler | None:
    global _scheduler
    if not settings.ALERT_SCHEDULER_ENABLED:
        return None
    if _scheduler is not None:
        return _scheduler

    scheduler = BackgroundScheduler()
    scheduler.add_job(
        run_scheduled_alert_evaluation,
        trigger="interval",
        seconds=settings.ALERT_EVAL_INTERVAL_SECONDS,
        id="nexusops_alert_evaluation",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    _scheduler = scheduler
    logger.info(
        "Alert scheduler started (interval=%ss)",
        settings.ALERT_EVAL_INTERVAL_SECONDS,
    )
    return scheduler


def stop_alert_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None
