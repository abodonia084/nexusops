"""A server is only reported as online after it has been reached."""
from unittest.mock import patch
from uuid import uuid4

import pytest

from app.models.server import Server
from app.services import alert_scheduler
from app.services.metrics_service import HostMetrics, MetricsServiceError, derive_status
from app.services.secrets_service import encrypt

API = "/api/v1"


@pytest.fixture
def server(db_session):
    suffix = uuid4().hex[:12]
    row = Server(
        name=f"status-{suffix}",
        hostname=f"status-{suffix}.local",
        ip_address=f"test-{suffix}",
        ssh_encrypted_key=encrypt("not-a-real-key"),
        environment="DEV",
    )
    db_session.add(row)
    db_session.commit()
    yield row
    db_session.delete(row)
    db_session.commit()


def _set_status(db_session, server, status):
    server.status = status
    db_session.commit()


def test_new_server_is_offline_until_checked(server):
    assert server.status == "Offline"


def test_failed_ssh_test_marks_server_offline(client, admin_headers, db_session, server):
    _set_status(db_session, server, "Healthy")
    with patch(
        "app.services.server_service.collect_host_metrics",
        side_effect=MetricsServiceError("unreachable", timeout=True),
    ):
        response = client.post(f"{API}/servers/{server.id}/test-ssh", headers=admin_headers)
    assert response.status_code == 504
    db_session.refresh(server)
    assert server.status == "Offline"


def test_ssh_test_reports_status_from_usage(client, admin_headers, db_session, server):
    with patch(
        "app.services.server_service.collect_host_metrics",
        return_value=HostMetrics(cpu=5, ram=10, disk=95, uptime="1d 0h 0m"),
    ):
        response = client.post(f"{API}/servers/{server.id}/test-ssh", headers=admin_headers)
    assert response.status_code == 200
    db_session.refresh(server)
    assert server.status == "Critical"


def test_failed_collection_marks_server_offline(client, admin_headers, db_session, server):
    _set_status(db_session, server, "Healthy")
    with patch(
        "app.api.v1.monitoring.collect_host_metrics",
        side_effect=MetricsServiceError("unreachable", timeout=True),
    ):
        response = client.post(
            f"{API}/monitoring/servers/{server.id}/collect", headers=admin_headers
        )
    assert response.status_code == 504
    db_session.refresh(server)
    assert server.status == "Offline"


def test_scheduler_marks_unreachable_server_offline(db_session, server):
    _set_status(db_session, server, "Healthy")
    with (
        patch.object(
            alert_scheduler,
            "collect_host_metrics",
            side_effect=MetricsServiceError("unreachable", timeout=True),
        ),
        patch.object(alert_scheduler.server_repo, "list", return_value=[server]),
        patch.object(alert_scheduler, "SessionLocal", return_value=db_session),
    ):
        alert_scheduler.run_scheduled_alert_evaluation()
    assert db_session.get(Server, server.id).status == "Offline"


def test_derive_status():
    assert derive_status(10, 20, 30) == "Healthy"
    assert derive_status(10, 80, 30) == "Warning"
    assert derive_status(10, 20, 95) == "Critical"
