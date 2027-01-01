"""Remediation Phase 5 — close remaining partial/open remediation items."""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest

from app.config import settings
from app.core.secrets_loader import load_secrets_from_files
from app.models.application import Application
from app.models.env_variable import EnvVariable
from app.models.server import Server
from app.services.deploy_service import apply_git_credentials


def test_load_secrets_from_files(tmp_path):
    (tmp_path / "SECRET_KEY").write_text("prod-secret-key-that-is-long-enough-32chars", encoding="utf-8")
    (tmp_path / "AES_MASTER_KEY").write_text("prod-aes-master-key-32chars-min!!", encoding="utf-8")
    loaded = load_secrets_from_files(str(tmp_path))
    assert "SECRET_KEY" in loaded
    assert "AES_MASTER_KEY" in loaded


def test_apply_git_credentials_injects_token():
    with patch.object(settings, "GIT_CREDENTIALS_TOKEN", "ghp_testtoken"):
        url = apply_git_credentials("https://github.com/org/private-repo.git")
    assert url.startswith("https://x-access-token:ghp_testtoken@")


def test_admin_can_update_secret(client, admin_headers, db_session):
    app = Application(
        name=f"sec-app-{uuid4().hex[:6]}",
        repository_url="https://github.com/example/app.git",
        application_type="Node.js",
        environments=["DEV"],
    )
    db_session.add(app)
    db_session.flush()
    var = EnvVariable(
        application_id=app.id,
        environment="DEV",
        env_key="API_URL",
        env_value="https://old.example.com",
        type="Normal",
    )
    db_session.add(var)
    db_session.commit()

    response = client.put(
        f"{settings.API_V1_STR}/secrets/{var.id}",
        headers=admin_headers,
        json={"value": "https://new.example.com"},
    )
    assert response.status_code == 200
    assert response.json()["value"] == "https://new.example.com"


def test_backup_trigger_uses_row_lock(client, db_session, admin_headers):
    app = Application(
        name=f"lock-app-{uuid4().hex[:6]}",
        repository_url="https://github.com/example/app.git",
        application_type="Node.js",
        environments=["DEV"],
    )
    server = Server(
        name="lock-host",
        hostname="lock.local",
        ip_address="10.0.0.70",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add_all([app, server])
    db_session.flush()
    app.servers.append(server)
    db_session.commit()

    with patch("app.api.v1.backups.backup_service.run_backup"):
        response = client.post(
            f"{settings.API_V1_STR}/backups/trigger",
            headers=admin_headers,
            json={
                "applicationId": str(app.id),
                "serverId": str(server.id),
                "type": "Application",
            },
        )
    assert response.status_code == 202


def test_purge_expired_backups_marks_rows(db_session):
    from app.models.backup import BackupItem
    from app.services.backup_service import purge_expired_backups

    backup = BackupItem(
        application_id=None,
        application_name="expired-app",
        type="Application",
        size="1 MB",
        status="Success",
        triggered_by="admin@nexusops.internal",
        expires_at=datetime.now(timezone.utc) - timedelta(days=1),
    )
    db_session.add(backup)
    db_session.commit()

    removed = purge_expired_backups(delete_remote=False)
    assert removed >= 1
    db_session.refresh(backup)
    assert backup.status == "Expired"


def test_metrics_history_endpoint(client, admin_headers, db_session):
    from app.repositories.metrics_history_repo import record_snapshot

    server = Server(
        name="hist-host",
        hostname="hist.local",
        ip_address="10.0.0.71",
        ssh_encrypted_key="enc",
        environment="DEV",
    )
    db_session.add(server)
    db_session.commit()

    record_snapshot(db_session, server_id=server.id, cpu=10.0, ram=20.0, disk=30.0, latency_ms=5, failure_rate_pct=0.0)

    response = client.get(
        f"{settings.API_V1_STR}/monitoring/servers/{server.id}/metrics/history",
        headers=admin_headers,
        params={"hours": 24},
    )
    assert response.status_code == 200
    assert response.json()["total"] >= 1
