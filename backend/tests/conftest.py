"""Shared pytest fixtures for NexusOps API tests (Phase 10)."""
from __future__ import annotations

import os

# Disable login rate limiting for the test suite (all tests share one TestClient IP).
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")
os.environ.setdefault("ALERT_SCHEDULER_ENABLED", "false")
os.environ.setdefault("BACKUP_RETENTION_ENABLED", "false")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.core.database import get_db
from app.main import app

ADMIN_EMAIL = "admin@nexusops.internal"
ADMIN_PASSWORD = settings.SEED_USER_PASSWORD
VIEWER_EMAIL = "viewer@nexusops.internal"
VIEWER_PASSWORD = settings.SEED_USER_PASSWORD
DEVELOPER_EMAIL = "developer@nexusops.internal"
DEVELOPER_PASSWORD = settings.SEED_USER_PASSWORD


@pytest.fixture(autouse=True)
def disable_rate_limiting():
    settings.RATE_LIMIT_ENABLED = False
    from app.main import app

    app.state.limiter.enabled = False
    yield
    app.state.limiter.enabled = settings.RATE_LIMIT_ENABLED


@pytest.fixture(scope="session")
def db_engine():
    engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True)
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:
        pytest.skip(f"Database unavailable for integration tests: {exc}")
    if not settings.SEED_USER_PASSWORD:
        pytest.exit("Set SEED_USER_PASSWORD in backend/.env, run scripts/seed_users.py, then run the tests again.", 1)
    yield engine
    engine.dispose()


@pytest.fixture
def db_session(db_engine):
    session_local = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    session = session_local()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client(db_session):
    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def login(client: TestClient, username: str, password: str) -> dict:
    response = client.post(
        f"{settings.API_V1_STR}/auth/login",
        json={"username": username, "password": password},
    )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def admin_headers(client) -> dict[str, str]:
    payload = login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    return {"Authorization": f"Bearer {payload['accessToken']}"}


@pytest.fixture
def viewer_headers(client) -> dict[str, str]:
    payload = login(client, VIEWER_EMAIL, VIEWER_PASSWORD)
    return {"Authorization": f"Bearer {payload['accessToken']}"}
