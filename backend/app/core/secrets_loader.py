"""Production secret validation and external secret injection hooks (Remediation Phase 1).

Secrets are read from environment variables by default. When ``SECRETS_DIR`` is
set, file contents override env vars (Kubernetes/Vault Agent mount pattern).
When ``VAULT_ADDR`` + ``VAULT_TOKEN`` + ``VAULT_KV_PATH`` are set, Vault KV v2
values are fetched over HTTP at startup (Remediation Phase 6).
See ``docs/ops/secrets_management.md``.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Iterable

from pydantic import model_validator

# Known development defaults that must never ship to production.
DEV_SECRET_KEY = "supersecretdevelopmentkeythatisverylongandsecure"
DEV_AES_MASTER_KEY = "tempmasterkeyforsecretsencryptions"
DEV_DB_PASSWORD = "postgres"

LOCALHOST_CORS_FRAGMENTS = ("localhost", "127.0.0.1")

_FILE_SECRET_KEYS = ("SECRET_KEY", "AES_MASTER_KEY", "POSTGRES_PASSWORD")
_VAULT_SECRET_KEYS = _FILE_SECRET_KEYS


def load_secrets_from_files(secrets_dir: str | None) -> dict[str, str]:
    """Read secret values from ``SECRETS_DIR/<KEY>`` files when present."""
    if not secrets_dir:
        return {}
    root = Path(secrets_dir)
    if not root.is_dir():
        raise ValueError(f"SECRETS_DIR '{secrets_dir}' is not a directory.")

    loaded: dict[str, str] = {}
    for key in _FILE_SECRET_KEYS:
        file_path = root / key
        if file_path.is_file():
            value = file_path.read_text(encoding="utf-8").strip()
            if value:
                loaded[key] = value
    return loaded


def load_secrets_from_vault(
    *,
    vault_addr: str | None,
    vault_token: str | None,
    vault_kv_path: str | None,
) -> dict[str, str]:
    """Fetch KV v2 secrets from HashiCorp Vault over HTTP."""
    if not vault_addr or not vault_token or not vault_kv_path:
        return {}

    base = vault_addr.rstrip("/")
    path = vault_kv_path.strip("/")
    url = f"{base}/v1/{path}"
    request = urllib.request.Request(
        url,
        headers={"X-Vault-Token": vault_token},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise ValueError(f"Vault request failed ({exc.code}): {exc.reason}") from exc
    except urllib.error.URLError as exc:
        raise ValueError(f"Vault unreachable: {exc.reason}") from exc

    data = payload.get("data", {}).get("data", {})
    if not isinstance(data, dict):
        raise ValueError("Vault response missing data.data map.")

    loaded: dict[str, str] = {}
    for key in _VAULT_SECRET_KEYS:
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            loaded[key] = value.strip()
    return loaded


def apply_external_secrets_to_settings(settings_obj) -> None:
    """Mutate a Settings instance with file- and Vault-backed secret overrides."""
    secrets_dir = os.environ.get("SECRETS_DIR") or getattr(settings_obj, "SECRETS_DIR", None)
    overrides = load_secrets_from_files(secrets_dir)

    vault_overrides = load_secrets_from_vault(
        vault_addr=getattr(settings_obj, "VAULT_ADDR", None),
        vault_token=getattr(settings_obj, "VAULT_TOKEN", None),
        vault_kv_path=getattr(settings_obj, "VAULT_KV_PATH", None),
    )
    overrides.update(vault_overrides)

    for key, value in overrides.items():
        setattr(settings_obj, key, value)


def apply_file_secrets_to_settings(settings_obj) -> None:
    """Backward-compatible alias for external secret injection."""
    apply_external_secrets_to_settings(settings_obj)


def _forbidden_production_values() -> dict[str, Iterable[str]]:
    return {
        "SECRET_KEY": (DEV_SECRET_KEY,),
        "AES_MASTER_KEY": (DEV_AES_MASTER_KEY,),
        "POSTGRES_PASSWORD": (DEV_DB_PASSWORD,),
    }


def validate_production_secrets(
    *,
    environment: str,
    secret_key: str,
    aes_master_key: str,
    postgres_password: str,
    cors_origins: str,
    ssh_trust_on_first_use: bool,
) -> None:
    """Raise ``ValueError`` when production settings are unsafe."""
    if environment.lower() != "production":
        return

    forbidden = _forbidden_production_values()
    if secret_key in forbidden["SECRET_KEY"] or len(secret_key) < 32:
        raise ValueError(
            "SECRET_KEY must be a unique value of at least 32 characters in production."
        )
    if aes_master_key in forbidden["AES_MASTER_KEY"] or len(aes_master_key) < 32:
        raise ValueError(
            "AES_MASTER_KEY must be a unique value of at least 32 characters in production."
        )
    if postgres_password in forbidden["POSTGRES_PASSWORD"]:
        raise ValueError(
            "POSTGRES_PASSWORD must not use the development default in production."
        )

    cors_lower = cors_origins.lower()
    if any(fragment in cors_lower for fragment in LOCALHOST_CORS_FRAGMENTS):
        raise ValueError(
            "CORS_ORIGINS must list production SPA origin(s) only — not localhost."
        )

    if ssh_trust_on_first_use:
        raise ValueError(
            "SSH_TRUST_ON_FIRST_USE must be false in production; register host keys explicitly."
        )


def apply_production_secret_validator(settings_cls):
    """Attach a pydantic ``model_validator`` to a Settings class."""

    @model_validator(mode="after")
    def _validate_production(self):
        validate_production_secrets(
            environment=self.ENVIRONMENT,
            secret_key=self.SECRET_KEY,
            aes_master_key=self.AES_MASTER_KEY,
            postgres_password=self.POSTGRES_PASSWORD,
            cors_origins=self.CORS_ORIGINS,
            ssh_trust_on_first_use=self.SSH_TRUST_ON_FIRST_USE,
        )
        return self

    settings_cls._validate_production = _validate_production
    return settings_cls
