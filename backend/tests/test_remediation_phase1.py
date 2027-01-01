"""Remediation Phase 1 tests — CSRF, production secrets, deploy runtime, SSH fingerprints."""
import pytest
from pydantic import ValidationError

from app.config import Settings
from app.core.csrf import CSRF_COOKIE_NAME, CSRF_HEADER_NAME, generate_csrf_token, validate_csrf
from app.core.secrets_loader import validate_production_secrets
from app.services.deploy_runtime import build_docker_run_command
from app.services.ssh_client import compute_host_key_fingerprint


def test_build_docker_run_command_includes_ports_and_env():
    command = build_docker_run_command(
        container="my-app-dev",
        image="opsdeck/my-app:abc12345",
        published_port=8080,
        container_port=3000,
        env_vars={"NODE_ENV": "production", "API_KEY": "secret"},
    )
    assert "-p 8080:3000" in command
    assert "NODE_ENV=production" in command
    assert "API_KEY=secret" in command
    assert "--name 'my-app-dev'" in command or '--name "my-app-dev"' in command or "my-app-dev" in command


def test_production_rejects_development_secret_key():
    with pytest.raises(ValidationError):
        Settings(
            ENVIRONMENT="production",
            SECRET_KEY="supersecretdevelopmentkeythatisverylongandsecure",
            AES_MASTER_KEY="a" * 32,
            POSTGRES_PASSWORD="strong-production-password",
            CORS_ORIGINS="https://ops.example.com",
            SSH_TRUST_ON_FIRST_USE=False,
        )


def test_production_rejects_localhost_cors():
    with pytest.raises(ValidationError):
        Settings(
            ENVIRONMENT="production",
            SECRET_KEY="x" * 40,
            AES_MASTER_KEY="y" * 40,
            POSTGRES_PASSWORD="strong-production-password",
            CORS_ORIGINS="http://localhost:3000",
            SSH_TRUST_ON_FIRST_USE=False,
        )


def test_validate_production_secrets_helper():
    with pytest.raises(ValueError, match="SSH_TRUST_ON_FIRST_USE"):
        validate_production_secrets(
            environment="production",
            secret_key="x" * 40,
            aes_master_key="y" * 40,
            postgres_password="strong-production-password",
            cors_origins="https://ops.example.com",
            ssh_trust_on_first_use=True,
        )


def test_csrf_blocks_mismatched_token_when_cookies_enabled(monkeypatch):
    from starlette.requests import Request

    monkeypatch.setattr("app.core.csrf.settings.USE_HTTPONLY_COOKIES", True)

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/logout",
        "headers": [
            (b"cookie", f"{CSRF_COOKIE_NAME}=cookie-token".encode()),
            (CSRF_HEADER_NAME.lower().encode(), b"header-token"),
        ],
    }
    request = Request(scope)

    with pytest.raises(Exception) as exc:
        validate_csrf(request)
    assert exc.value.status_code == 403


def test_csrf_allows_matching_token_when_cookies_enabled(monkeypatch):
    from starlette.requests import Request

    monkeypatch.setattr("app.core.csrf.settings.USE_HTTPONLY_COOKIES", True)
    token = generate_csrf_token()

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/logout",
        "headers": [
            (b"cookie", f"{CSRF_COOKIE_NAME}={token}".encode()),
            (CSRF_HEADER_NAME.lower().encode(), token.encode()),
        ],
    }
    request = Request(scope)
    validate_csrf(request)


def test_compute_host_key_fingerprint_prefix():
    import paramiko

    key = paramiko.RSAKey.generate(1024)
    fingerprint = compute_host_key_fingerprint(key)
    assert fingerprint.startswith("SHA256:")
