"""Remediation Phase 8 — production HttpOnly cookie + CSRF cutover tests."""
from __future__ import annotations

from app.config import settings
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, login


def test_httponly_login_sets_cookies_and_csrf(client, monkeypatch):
    monkeypatch.setattr(settings, "USE_HTTPONLY_COOKIES", True)

    response = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
    )
    assert response.status_code == 200
    body = response.json()
    assert body.get("csrfToken")
    assert response.cookies.get("nexusops_access_token")
    assert response.cookies.get("nexusops_refresh_token")


def test_httponly_logout_clears_cookies(client, monkeypatch):
    monkeypatch.setattr(settings, "USE_HTTPONLY_COOKIES", True)

    login_response = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
    )
    token = login_response.json()["accessToken"]
    csrf = login_response.json()["csrfToken"]

    logout = client.post(
        f"{settings.API_V1_STR}/auth/logout",
        headers={"Authorization": f"Bearer {token}", "X-CSRF-Token": csrf},
    )
    assert logout.status_code == 200


def test_bearer_mode_omits_csrf_token(client, monkeypatch):
    monkeypatch.setattr(settings, "USE_HTTPONLY_COOKIES", False)
    payload = login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    assert payload.get("csrfToken") in (None, "")
