"""Remediation Phase 3 tests — mocked SSH services, RBAC, user lifecycle, metrics history."""
from __future__ import annotations

from unittest.mock import MagicMock, patch
from secrets import token_urlsafe
from uuid import uuid4

import pytest

from app.config import settings
from tests.conftest import DEVELOPER_EMAIL, DEVELOPER_PASSWORD, VIEWER_EMAIL, VIEWER_PASSWORD
from app.core.security import create_access_token, create_refresh_token
from app.models.application import Application
from app.models.server import Server
from app.models.user import User
from app.repositories.metrics_history_repo import list_for_server, record_snapshot
from app.repositories.user_repo import user_repo


def test_viewer_cannot_trigger_backup(client, viewer_headers, db_session):
    app = Application(
        name=f"bk-app-{uuid4().hex[:6]}",
        repository_url="https://github.com/example/app.git",
        application_type="Node.js",
        environments=["DEV"],
    )
    server = Server(
        name="bk-host",
        hostname="bk.local",
        ip_address="10.0.0.50",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add_all([app, server])
    db_session.flush()
    app.servers.append(server)
    db_session.commit()

    response = client.post(
        f"{settings.API_V1_STR}/backups/trigger",
        headers=viewer_headers,
        json={
            "applicationId": str(app.id),
            "serverId": str(server.id),
            "type": "Application",
        },
    )
    assert response.status_code == 403


def test_developer_cannot_trigger_rollback(client, db_session, admin_headers):
    from app.models.deployment import Deployment

    app = Application(
        name=f"rb-app-{uuid4().hex[:6]}",
        repository_url="https://github.com/example/app.git",
        application_type="Node.js",
        environments=["DEV"],
    )
    server = Server(
        name="rb-host",
        hostname="rb.local",
        ip_address="10.0.0.51",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add_all([app, server])
    db_session.flush()
    app.servers.append(server)
    target = Deployment(
        application_id=app.id,
        server_id=server.id,
        environment="DEV",
        status="Success",
        git_ref_type="branch",
        git_ref_value="main",
        commit_hash="abc123456789",
        deployed_by="admin@nexusops.internal",
    )
    db_session.add(target)
    db_session.commit()

    dev_login = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": DEVELOPER_EMAIL, "password": DEVELOPER_PASSWORD},
    )
    dev_headers = {"Authorization": f"Bearer {dev_login.json()['accessToken']}"}

    response = client.post(
        f"{settings.API_V1_STR}/deployments/rollback",
        headers=dev_headers,
        json={"targetDeploymentId": str(target.id)},
    )
    assert response.status_code == 403


@patch("app.services.docker_service.container_logs")
def test_list_containers_uses_mocked_docker(mock_logs, client, admin_headers, db_session):
    mock_logs.return_value = ["line-one", "line-two"]
    server = Server(
        name="docker-host",
        hostname="docker.local",
        ip_address="10.0.0.52",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add(server)
    db_session.commit()

    with patch("app.services.docker_service.list_containers", return_value=[{
        "id": "abc123",
        "server_id": str(server.id),
        "server_name": server.name,
        "name": "web",
        "image": "img:latest",
        "status": "running",
        "uptime": "Up 1 hour",
        "ports": "8080:80",
        "cpu_percent": 1.0,
        "memory_usage": "10MiB",
    }]):
        listed = client.get(
            f"{settings.API_V1_STR}/servers/{server.id}/docker/containers",
            headers=admin_headers,
        )
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    logs = client.get(
        f"{settings.API_V1_STR}/servers/{server.id}/docker/containers/web/logs",
        headers=admin_headers,
    )
    assert logs.status_code == 200
    assert logs.json()["lines"] == ["line-one", "line-two"]


def test_admin_can_create_and_deactivate_user(client, admin_headers):
    temporary = token_urlsafe(16)
    email = f"phase3-{uuid4().hex[:8]}@nexusops.internal"
    create = client.post(
        f"{settings.API_V1_STR}/users",
        headers=admin_headers,
        json={
            "username": f"user_{uuid4().hex[:6]}",
            "email": email,
            "password": temporary,
            "role": "Viewer",
        },
    )
    assert create.status_code == 201
    user_id = create.json()["id"]

    deactivate = client.patch(
        f"{settings.API_V1_STR}/users/{user_id}/deactivate",
        headers=admin_headers,
    )
    assert deactivate.status_code == 200
    assert deactivate.json()["isActive"] is False


def test_admin_can_reset_user_password(client, admin_headers, db_session):
    temporary, replacement = token_urlsafe(16), token_urlsafe(16)
    email = f"phase3-pw-{uuid4().hex[:8]}@nexusops.internal"
    create = client.post(
        f"{settings.API_V1_STR}/users",
        headers=admin_headers,
        json={
            "username": f"pw_{uuid4().hex[:6]}",
            "email": email,
            "password": temporary,
            "role": "Viewer",
        },
    )
    assert create.status_code == 201
    user_id = create.json()["id"]

    reset = client.patch(
        f"{settings.API_V1_STR}/users/{user_id}/password",
        headers=admin_headers,
        json={"password": replacement},
    )
    assert reset.status_code == 200

    login_old = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": email, "password": temporary},
    )
    assert login_old.status_code == 401

    login_new = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": email, "password": replacement},
    )
    assert login_new.status_code == 200


def test_role_change_bumps_token_version_and_invalidates_old_access_token(
    client, admin_headers, db_session
):
    user = user_repo.create_user(
        db_session,
        username=f"tv_{uuid4().hex[:4]}",
        email=f"tv-{uuid4().hex[:6]}@nexusops.internal",
        hashed_password="unused",
        role="Viewer",
    )
    old_token = create_access_token(user)
    user_repo.update_role(db_session, user, "Developer")

    me = client.get(
        f"{settings.API_V1_STR}/auth/me",
        headers={"Authorization": f"Bearer {old_token}"},
    )
    assert me.status_code == 401


def test_refresh_returns_new_tokens_after_role_change(client, db_session):
    user = user_repo.create_user(
        db_session,
        username=f"rf_{uuid4().hex[:4]}",
        email=f"rf-{uuid4().hex[:6]}@nexusops.internal",
        hashed_password="unused",
        role="Viewer",
    )
    refresh = create_refresh_token(user)
    user_repo.update_role(db_session, user, "DevOps")
    db_session.refresh(user)

    stale = client.post(
        f"{settings.API_V1_STR}/auth/refresh",
        json={"refreshToken": refresh},
    )
    assert stale.status_code == 401

    new_refresh = create_refresh_token(user)
    ok = client.post(
        f"{settings.API_V1_STR}/auth/refresh",
        json={"refreshToken": new_refresh},
    )
    assert ok.status_code == 200
    assert ok.json()["user"]["role"] == "DevOps"


def test_metrics_history_record_and_query(client, admin_headers, db_session):
    server = Server(
        name="metrics-host",
        hostname="metrics.local",
        ip_address="10.0.0.53",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add(server)
    db_session.commit()

    record_snapshot(
        db_session,
        server_id=server.id,
        cpu=12.5,
        ram=34.0,
        disk=55.5,
        latency_ms=20,
        failure_rate_pct=1.2,
    )

    response = client.get(
        f"{settings.API_V1_STR}/monitoring/servers/{server.id}/metrics/history",
        headers=admin_headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total"] >= 1
    assert body["points"][0]["cpu"] == 12.5


@patch("app.services.backup_service.read_artifact_bytes")
def test_backup_download_requires_admin_or_devops(mock_read, client, admin_headers, db_session):
    from app.models.backup import BackupItem

    server = Server(
        name="dl-host",
        hostname="dl.local",
        ip_address="10.0.0.54",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    app = Application(
        name=f"dl-app-{uuid4().hex[:6]}",
        repository_url="https://github.com/example/app.git",
        application_type="Node.js",
        environments=["DEV"],
    )
    db_session.add_all([server, app])
    db_session.flush()
    backup = BackupItem(
        application_id=app.id,
        application_name=app.name,
        type="Application",
        size="1M",
        status="Success",
        triggered_by="admin@nexusops.internal",
        server_id=server.id,
        artifact_path="/tmp/nexusops-backups/app.tar.gz",
    )
    db_session.add(backup)
    db_session.commit()
    mock_read.return_value = (b"artifact-bytes", "app.tar.gz")

    ok = client.get(
        f"{settings.API_V1_STR}/backups/{backup.id}/download",
        headers=admin_headers,
    )
    assert ok.status_code == 200
    assert ok.content == b"artifact-bytes"

    viewer = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": VIEWER_EMAIL, "password": VIEWER_PASSWORD},
    )
    denied = client.get(
        f"{settings.API_V1_STR}/backups/{backup.id}/download",
        headers={"Authorization": f"Bearer {viewer.json()['accessToken']}"},
    )
    assert denied.status_code == 403
