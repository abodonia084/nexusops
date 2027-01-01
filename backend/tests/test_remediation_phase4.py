"""Remediation Phase 4 tests — audit filters, product policy, docker image delete guard."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import pytest

from app.config import settings
from tests.conftest import DEVELOPER_EMAIL, DEVELOPER_PASSWORD
from app.models.audit import AuditLog
from app.models.application import Application
from app.models.server import Server
from app.models.user import User


def _developer_headers(client) -> dict[str, str]:
    response = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": DEVELOPER_EMAIL, "password": DEVELOPER_PASSWORD},
    )
    assert response.status_code == 200, response.text
    token = response.json()["accessToken"]
    return {"Authorization": f"Bearer {token}"}


def test_audit_logs_date_range_filter(client, admin_headers, db_session):
    action = f"TEST_DATE_{uuid4().hex[:6]}"
    now = datetime.now(timezone.utc)
    db_session.add_all(
        [
            AuditLog(
                user_id="u1",
                username="admin@nexusops.internal",
                role="Admin",
                action=action,
                resource="Auth",
                details="older",
                ip_address="127.0.0.1",
                created_at=now - timedelta(days=10),
            ),
            AuditLog(
                user_id="u1",
                username="admin@nexusops.internal",
                role="Admin",
                action=action,
                resource="Auth",
                details="recent",
                ip_address="127.0.0.1",
                created_at=now - timedelta(hours=1),
            ),
        ]
    )
    db_session.commit()

    from_date = (now - timedelta(days=2)).isoformat()
    response = client.get(
        f"{settings.API_V1_STR}/audit-logs",
        headers=admin_headers,
        params={"fromDate": from_date, "action": action, "limit": 50},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["logs"][0]["details"] == "recent"


def test_audit_logs_service_filter(client, admin_headers, db_session):
    action = f"TEST_SVC_{uuid4().hex[:6]}"
    now = datetime.now(timezone.utc)
    db_session.add_all(
        [
            AuditLog(
                user_id="u1",
                username="admin@nexusops.internal",
                role="Admin",
                action=action,
                resource="Server: prod-host",
                details="server event",
                ip_address="127.0.0.1",
                created_at=now,
            ),
            AuditLog(
                user_id="u1",
                username="admin@nexusops.internal",
                role="Admin",
                action=action,
                resource="auth",
                details="auth event",
                ip_address="127.0.0.1",
                created_at=now,
            ),
        ]
    )
    db_session.commit()

    servers = client.get(
        f"{settings.API_V1_STR}/audit-logs",
        headers=admin_headers,
        params={"service": "Servers", "action": action, "limit": 50},
    )
    assert servers.status_code == 200
    assert servers.json()["total"] == 1
    assert servers.json()["logs"][0]["resource"].startswith("Server:")


def test_audit_logs_pagination(client, admin_headers, db_session):
    action = f"TEST_PAGE_{uuid4().hex[:6]}"
    now = datetime.now(timezone.utc)
    for i in range(5):
        db_session.add(
            AuditLog(
                user_id="u1",
                username="admin@nexusops.internal",
                role="Admin",
                action=action,
                resource=f"Resource-{i}",
                details=f"row-{i}",
                ip_address="127.0.0.1",
                created_at=now - timedelta(minutes=i),
            )
        )
    db_session.commit()

    page1 = client.get(
        f"{settings.API_V1_STR}/audit-logs",
        headers=admin_headers,
        params={"action": action, "limit": 2, "offset": 0},
    )
    page2 = client.get(
        f"{settings.API_V1_STR}/audit-logs",
        headers=admin_headers,
        params={"action": action, "limit": 2, "offset": 2},
    )
    assert page1.status_code == 200
    assert page2.status_code == 200
    assert len(page1.json()["logs"]) == 2
    assert page1.json()["total"] == 5
    ids1 = {log["id"] for log in page1.json()["logs"]}
    ids2 = {log["id"] for log in page2.json()["logs"]}
    assert ids1.isdisjoint(ids2)


def test_audit_logs_sort_ascending(client, admin_headers, db_session):
    action = f"TEST_SORT_{uuid4().hex[:6]}"
    now = datetime.now(timezone.utc)
    db_session.add_all(
        [
            AuditLog(
                user_id="u1",
                username="admin@nexusops.internal",
                role="Admin",
                action=action,
                resource="Server: z-host",
                details="z",
                ip_address="127.0.0.1",
                created_at=now,
            ),
            AuditLog(
                user_id="u1",
                username="admin@nexusops.internal",
                role="Admin",
                action=action,
                resource="Server: a-host",
                details="a",
                ip_address="127.0.0.1",
                created_at=now - timedelta(minutes=5),
            ),
        ]
    )
    db_session.commit()

    response = client.get(
        f"{settings.API_V1_STR}/audit-logs",
        headers=admin_headers,
        params={"action": action, "sortBy": "resource", "sortDir": "asc", "limit": 10},
    )
    assert response.status_code == 200
    resources = [log["resource"] for log in response.json()["logs"]]
    assert resources == sorted(resources)


def test_developer_can_trigger_backup(client, db_session):
    app = Application(
        name=f"r4-app-{uuid4().hex[:6]}",
        repository_url="https://github.com/example/app.git",
        application_type="Node.js",
        environments=["DEV"],
    )
    server = Server(
        name="r4-host",
        hostname="r4.local",
        ip_address="10.0.0.60",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add_all([app, server])
    db_session.flush()
    app.servers.append(server)
    db_session.commit()

    headers = _developer_headers(client)
    with patch("app.api.v1.backups.backup_service.run_backup"):
        response = client.post(
            f"{settings.API_V1_STR}/backups/trigger",
            headers=headers,
            json={
                "applicationId": str(app.id),
                "serverId": str(server.id),
                "type": "Application",
            },
        )
    assert response.status_code == 202


def test_viewer_sees_masked_user_emails(client, viewer_headers, db_session):
    admin = db_session.query(User).filter(User.email == "admin@nexusops.internal").one()
    response = client.get(f"{settings.API_V1_STR}/users", headers=viewer_headers)
    assert response.status_code == 200
    admin_row = next(u for u in response.json()["users"] if u["id"] == str(admin.id))
    assert admin_row["email"] != admin.email
    assert "@" in admin_row["email"]
    assert "***" in admin_row["email"]

    viewer_row = next(
        u for u in response.json()["users"] if u["email"] == "viewer@nexusops.internal"
    )
    assert viewer_row["email"] == "viewer@nexusops.internal"


def test_developer_cannot_delete_docker_image(client, db_session):
    server = Server(
        name="img-host",
        hostname="img.local",
        ip_address="10.0.0.61",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add(server)
    db_session.commit()

    headers = _developer_headers(client)
    response = client.delete(
        f"{settings.API_V1_STR}/servers/{server.id}/docker/images/sha256:abc123",
        headers=headers,
    )
    assert response.status_code == 403


def test_admin_remove_image_calls_service(client, admin_headers, db_session):
    server = Server(
        name="img-host2",
        hostname="img2.local",
        ip_address="10.0.0.62",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add(server)
    db_session.commit()

    with patch(
        "app.api.v1.docker.docker_service.remove_image",
        return_value={"image_ref": "repo:tag", "message": "removed"},
    ):
        response = client.delete(
            f"{settings.API_V1_STR}/servers/{server.id}/docker/images/repo%3Atag",
            headers=admin_headers,
        )
    assert response.status_code == 200
    assert response.json()["message"] == "removed"
