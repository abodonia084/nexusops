"""Synchronous alert-rule evaluation with sustained-breach enforcement."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.alert import AlertBreachState, AlertIncident, AlertRule
from app.models.deployment import Deployment
from app.models.server import Server
from app.repositories.alert_repo import alert_incident_repo, alert_rule_repo
from app.services.metrics_service import HostMetrics
from app.services import notification_service


def _metric_value(
    rule: AlertRule,
    *,
    metrics: HostMetrics,
    failure_rate_pct: float,
) -> float | None:
    metric = rule.metric
    if metric == "CPU":
        return metrics.cpu
    if metric == "RAM":
        return metrics.ram
    if metric == "Disk":
        return metrics.disk
    if metric == "Latency":
        return float(metrics.latency_ms)
    if metric == "FailureRate":
        return failure_rate_pct
    return None


def _is_breach(rule: AlertRule, value: float) -> bool:
    if rule.comparison == "greater_than":
        return value > rule.threshold
    return value < rule.threshold


def _severity(rule: AlertRule, value: float) -> str:
    if rule.comparison == "greater_than":
        if value >= rule.threshold + max(10, rule.threshold * 0.15):
            return "Critical"
    elif value <= rule.threshold - max(10, rule.threshold * 0.15):
        return "Critical"
    return "Warning"


def _get_breach_state(
    db: Session, rule_id: UUID, resource: str
) -> AlertBreachState | None:
    return (
        db.query(AlertBreachState)
        .filter(
            AlertBreachState.rule_id == rule_id,
            AlertBreachState.resource == resource,
        )
        .first()
    )


def _clear_breach_state(db: Session, rule_id: UUID, resource: str) -> None:
    state = _get_breach_state(db, rule_id, resource)
    if state is not None:
        db.delete(state)
        db.commit()


def _touch_breach_state(
    db: Session, rule_id: UUID, resource: str, now: datetime
) -> AlertBreachState:
    state = _get_breach_state(db, rule_id, resource)
    if state is None:
        state = AlertBreachState(rule_id=rule_id, resource=resource, breach_started_at=now)
        db.add(state)
        db.commit()
        db.refresh(state)
    return state


def compute_failure_rate_pct(db: Session, server_id: UUID, hours: int = 24) -> float:
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    q = db.query(Deployment).filter(
        Deployment.server_id == server_id,
        Deployment.created_at >= since,
    )
    total = q.count()
    if total == 0:
        return 0.0
    failed = q.filter(Deployment.status == "Failed").count()
    return round(100.0 * failed / total, 1)


def evaluate_server_alerts(
    db: Session,
    server: Server,
    metrics: HostMetrics,
) -> list[AlertIncident]:
    """Evaluate enabled rules for *server*; create deduped incidents + notify."""
    failure_rate = compute_failure_rate_pct(db, server.id)
    rules = alert_rule_repo.list_enabled(db)
    created: list[AlertIncident] = []
    now = datetime.now(timezone.utc)

    for rule in rules:
        value = _metric_value(rule, metrics=metrics, failure_rate_pct=failure_rate)
        resource = f"{server.name} ({server.hostname})"

        if value is None or not _is_breach(rule, value):
            _clear_breach_state(db, rule.id, resource)
            continue

        breach = _touch_breach_state(db, rule.id, resource, now)
        started = breach.breach_started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        sustained = now - started
        if sustained < timedelta(minutes=rule.duration_minutes):
            continue

        if alert_incident_repo.get_open_for_rule(db, rule.id, resource):
            continue

        severity = _severity(rule, value)
        unit = "%" if rule.metric in {"CPU", "RAM", "Disk", "FailureRate"} else "ms"
        message = (
            f"{rule.metric} is {value}{unit} "
            f"({rule.comparison.replace('_', ' ')} threshold {rule.threshold}{unit}) "
            f"for ≥ {rule.duration_minutes} min."
        )

        incident = alert_incident_repo.create(
            db,
            {
                "rule_id": rule.id,
                "rule_name": rule.name,
                "severity": severity,
                "resource": resource,
                "message": message,
                "is_resolved": False,
            },
        )
        created.append(incident)

        notification_service.notify_incident(
            list(rule.channels or []),
            title=f"Alert: {rule.name}",
            message=f"{resource} — {message}",
            severity=severity,
        )

    return created
