"""Remediation Phase 9 — notification config, dashboard API, coverage hooks."""
from __future__ import annotations

from app.config import settings
from app.services import notification_service


def test_notification_channels_report_unconfigured_by_default():
    configured = notification_service.configured_channels()
    assert configured["slack"] is False
    assert configured["teams"] is False
    assert configured["email"] is False


def test_send_alert_skips_when_webhook_unset():
    assert notification_service.send_alert("slack", title="t", message="m", severity="High") is False


def test_dashboard_summary_requires_auth(client, admin_headers):
    anon = client.get(f"{settings.API_V1_STR}/dashboard/summary")
    assert anon.status_code == 401

    authed = client.get(f"{settings.API_V1_STR}/dashboard/summary", headers=admin_headers)
    assert authed.status_code == 200
    data = authed.json()
    assert "counts" in data
    assert "recentAuditLogs" in data
