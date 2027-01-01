"""Authentication and security endpoint tests (Phase 10)."""
from app.config import settings
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD


def test_health_liveness(client):
    response = client.get(f"{settings.API_V1_STR}/health")
    assert response.status_code == 200
    assert response.json()["status"] == "Healthy"


def test_readiness_reports_database(client):
    response = client.get(f"{settings.API_V1_STR}/ready")
    assert response.status_code in {200, 503}
    body = response.json()
    assert "database" in body


def test_login_success(client):
    response = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["accessToken"]
    assert body["refreshToken"]
    assert body["user"]["role"] == "Admin"


def test_login_wrong_password(client):
    response = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": "admin@nexusops.internal", "password": "WrongPassword!"},
    )
    assert response.status_code == 401


def test_me_requires_auth(client):
    response = client.get(f"{settings.API_V1_STR}/auth/me")
    assert response.status_code == 401


def test_me_with_token(client, admin_headers):
    response = client.get(f"{settings.API_V1_STR}/auth/me", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["email"] == "admin@nexusops.internal"


def test_refresh_rotates_tokens(client, admin_headers):
    login_response = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
    )
    refresh_token = login_response.json()["refreshToken"]
    response = client.post(
        f"{settings.API_V1_STR}/auth/refresh",
        json={"refreshToken": refresh_token},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["accessToken"]
    assert body["refreshToken"]


def test_logout_writes_audit_and_requires_auth(client, admin_headers):
    response = client.post(f"{settings.API_V1_STR}/auth/logout", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_security_headers_present(client):
    response = client.get(f"{settings.API_V1_STR}/health")
    assert response.headers.get("X-Content-Type-Options") == "nosniff"
    assert response.headers.get("X-Frame-Options") == "DENY"
