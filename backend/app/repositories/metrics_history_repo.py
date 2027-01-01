"""Persisted server metric snapshots (Remediation Phase 3)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.metrics_history import ServerMetricsHistory


def record_snapshot(
    db: Session,
    *,
    server_id: UUID,
    cpu: float,
    ram: float,
    disk: float,
    latency_ms: int,
    failure_rate_pct: float,
) -> ServerMetricsHistory:
    row = ServerMetricsHistory(
        server_id=server_id,
        cpu_usage_pct=cpu,
        ram_usage_pct=ram,
        disk_usage_pct=disk,
        latency_ms=latency_ms,
        failure_rate_pct=failure_rate_pct,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def list_for_server(
    db: Session,
    server_id: UUID,
    *,
    hours: int = 24,
    limit: int = 500,
) -> list[ServerMetricsHistory]:
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    return (
        db.query(ServerMetricsHistory)
        .filter(
            ServerMetricsHistory.server_id == server_id,
            ServerMetricsHistory.collected_at >= since,
        )
        .order_by(ServerMetricsHistory.collected_at.asc())
        .limit(limit)
        .all()
    )
