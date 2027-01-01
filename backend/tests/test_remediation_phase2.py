"""Remediation Phase 2 tests — rate limits, alert duration, durable logs, backup metadata."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import pytest
from starlette.requests import Request

from app.config import settings
from app.core.rate_limit import get_rate_limit_key
from app.models.alert import AlertBreachState, AlertRule
from app.models.application import Application
from app.models.deployment import Deployment
from app.models.server import Server
from app.services import alert_engine
from app.services.log_broker import LogBroker
from app.services.metrics_service import HostMetrics


def _make_request(path: str, *, auth: str | None = None) -> Request:
    headers = []
    if auth:
        headers.append((b"authorization", auth.encode()))
    scope = {
        "type": "http",
        "method": "GET",
        "path": path,
        "headers": headers,
        "client": ("127.0.0.1", 5000),
        "server": ("testserver", 80),
    }
    return Request(scope)


def test_login_rate_limit_key_is_ip_only():
    request = _make_request("/api/v1/auth/login")
    assert get_rate_limit_key(request) == "127.0.0.1"


def test_health_probes_use_ip_only_key():
    request = _make_request("/api/v1/ready")
    assert get_rate_limit_key(request) == "127.0.0.1"


def test_authenticated_rate_limit_key_includes_user_and_ip(admin_headers):
    token = admin_headers["Authorization"].removeprefix("Bearer ")
    request = _make_request("/api/v1/servers", auth=f"Bearer {token}")
    key = get_rate_limit_key(request)
    assert key.endswith(":127.0.0.1")
    assert key.count(":") == 1


def test_alert_duration_blocks_immediate_incident(db_session):
    server = Server(
        id=uuid4(),
        name="web-01",
        hostname="web-01.local",
        ip_address="10.0.0.1",
        ssh_port=22,
        ssh_username="deploy",
        ssh_encrypted_key="enc",
        environment="DEV",
        status="Healthy",
    )
    rule = AlertRule(
        id=uuid4(),
        name="High CPU",
        metric="CPU",
        threshold=80.0,
        comparison="greater_than",
        duration_minutes=5,
        channels=["slack"],
        is_enabled=True,
    )
    db_session.add_all([server, rule])
    db_session.commit()

    metrics = HostMetrics(cpu=95.0, ram=10.0, disk=10.0, uptime="up", docker_installed=True, latency_ms=12)

    with patch("app.services.alert_engine.alert_rule_repo.list_enabled", return_value=[rule]):
        created = alert_engine.evaluate_server_alerts(db_session, server, metrics)
    assert created == []

    breach = (
        db_session.query(AlertBreachState)
        .filter(AlertBreachState.rule_id == rule.id)
        .one()
    )
    assert breach.resource == "web-01 (web-01.local)"


def test_alert_duration_creates_incident_after_sustained_breach(db_session):
    server = Server(
        id=uuid4(),
        name="web-02",
        hostname="web-02.local",
        ip_address="10.0.0.2",
        ssh_port=22,
        ssh_username="deploy",
        ssh_encrypted_key="enc",
        environment="DEV",
        status="Healthy",
    )
    rule = AlertRule(
        id=uuid4(),
        name="High RAM",
        metric="RAM",
        threshold=70.0,
        comparison="greater_than",
        duration_minutes=1,
        channels=[],
        is_enabled=True,
    )
    db_session.add_all([server, rule])
    db_session.commit()

    resource = "web-02 (web-02.local)"
    db_session.add(
        AlertBreachState(
            rule_id=rule.id,
            resource=resource,
            breach_started_at=datetime.now(timezone.utc) - timedelta(minutes=2),
        )
    )
    db_session.commit()

    metrics = HostMetrics(cpu=10.0, ram=90.0, disk=10.0, uptime="up", docker_installed=True, latency_ms=8)

    with patch("app.services.alert_engine.notification_service.notify_incident"):
        created = alert_engine.evaluate_server_alerts(db_session, server, metrics)

    assert len(created) == 1
    assert created[0].rule_name == "High RAM"


def test_log_broker_persists_lines(db_session):
    server = Server(
        name="log-host",
        hostname="log.local",
        ip_address="10.0.0.9",
        ssh_encrypted_key="encrypted-key",
        environment="DEV",
    )
    app = Application(
        name=f"log-app-{uuid4().hex[:8]}",
        repository_url="https://github.com/example/repo.git",
        application_type="Node.js",
        environments=["DEV"],
    )
    db_session.add_all([server, app])
    db_session.flush()
    app.servers.append(server)

    dep = Deployment(
        application_id=app.id,
        server_id=server.id,
        environment="DEV",
        status="Running",
        git_ref_type="branch",
        git_ref_value="main",
        commit_hash="abc123",
        deployed_by="tester@example.com",
    )
    db_session.add(dep)
    db_session.commit()

    broker = LogBroker()
    did = str(dep.id)
    broker.create(did)
    broker.append(did, "line-one")
    broker.append(did, "line-two")

    db_session.refresh(dep)
    assert "line-one" in dep.log_text
    assert "line-two" in dep.log_text

    reloaded = LogBroker()
    lines = reloaded.get_persisted_lines(did)
    assert lines == ["line-one", "line-two"]


def test_health_and_ready_endpoints(client):
    health = client.get(f"{settings.API_V1_STR}/health")
    assert health.status_code == 200
    assert health.json()["status"] == "Healthy"

    ready = client.get(f"{settings.API_V1_STR}/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] == "Healthy"
