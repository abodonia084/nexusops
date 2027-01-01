"""Remediation Phase 6 — ops infrastructure + final debt closure."""
from __future__ import annotations

import json
from secrets import token_urlsafe
from unittest.mock import MagicMock, patch

import pytest

from app.config import settings
from app.core.secrets_loader import load_secrets_from_vault
from app.services import offsite_storage


def test_load_secrets_from_vault_empty_when_unconfigured():
    assert load_secrets_from_vault(vault_addr=None, vault_token=None, vault_kv_path=None) == {}


def test_load_secrets_from_vault_parses_kv_payload():
    secret_key, aes_master_key = token_urlsafe(32), token_urlsafe(32)
    payload = {
        "data": {
            "data": {
                "SECRET_KEY": secret_key,
                "AES_MASTER_KEY": aes_master_key,
            }
        }
    }
    mock_response = MagicMock()
    mock_response.read.return_value = json.dumps(payload).encode("utf-8")
    mock_response.__enter__ = lambda self: self
    mock_response.__exit__ = MagicMock(return_value=False)

    with patch("urllib.request.urlopen", return_value=mock_response):
        loaded = load_secrets_from_vault(
            vault_addr="https://vault.example.com",
            vault_token="s.test",
            vault_kv_path="secret/data/nexusops",
        )
    assert loaded["SECRET_KEY"] == secret_key
    assert loaded["AES_MASTER_KEY"] == aes_master_key


def test_offsite_storage_build_object_key():
    key = offsite_storage.build_object_key(backup_id="abc-123", filename="app.tar.gz")
    assert key.endswith("abc-123/app.tar.gz")
    assert key.startswith(settings.BACKUP_S3_PREFIX)


def test_prometheus_metrics_endpoint(client):
    response = client.get(f"{settings.API_V1_STR}/metrics/prometheus")
    assert response.status_code == 200
    assert "nexusops_up 1" in response.text
    assert "nexusops_db_up" in response.text


def test_offsite_delete_skips_when_disabled():
    offsite_storage.delete_object(uri="s3://bucket/key/object.dump")
