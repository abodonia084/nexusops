"""Remediation Phase 7 — automated API e2e smoke (mirrors scripts/ops/e2e_api_smoke.sh)."""
from __future__ import annotations

from app.config import settings
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, VIEWER_EMAIL, VIEWER_PASSWORD, login


def test_health_ready_and_prometheus(client):
    health = client.get(f"{settings.API_V1_STR}/health")
    assert health.status_code == 200
    assert health.json()["status"] == "Healthy"

    ready = client.get(f"{settings.API_V1_STR}/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] == "Healthy"

    metrics = client.get(f"{settings.API_V1_STR}/metrics/prometheus")
    assert metrics.status_code == 200
    assert "nexusops_up 1" in metrics.text


def test_login_rbac_and_dashboard_smoke(client):
    admin = login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    admin_headers = {"Authorization": f"Bearer {admin['accessToken']}"}

    summary = client.get(f"{settings.API_V1_STR}/dashboard/summary", headers=admin_headers)
    assert summary.status_code == 200
    assert "counts" in summary.json()

    audit = client.get(f"{settings.API_V1_STR}/audit-logs?limit=5", headers=admin_headers)
    assert audit.status_code == 200
    assert "logs" in audit.json()

    servers = client.get(f"{settings.API_V1_STR}/servers", headers=admin_headers)
    assert servers.status_code == 200
    assert "servers" in servers.json()


def test_viewer_cannot_register_server(client):
    viewer = login(client, VIEWER_EMAIL, VIEWER_PASSWORD)
    viewer_headers = {"Authorization": f"Bearer {viewer['accessToken']}"}
    response = client.post(
        f"{settings.API_V1_STR}/servers",
        headers=viewer_headers,
        json={
            "name": "deny-host",
            "hostname": "deny.local",
            "ipAddress": "10.0.0.99",
            "sshPort": 22,
            "sshUsername": "root",
            "sshPrivateKey": "dummy-key",
            "environment": "DEV",
        },
    )
    assert response.status_code == 403
