"""Tests for local-first deploy helpers."""
from app.services import local_build_service


def test_resolve_env_compose_config_sit():
    cfg = {
        "SIT": {
            "composeFile": "docker-compose.staging.yml",
            "composeProject": "order-tracking-staging",
            "services": ["backend", "frontend"],
            "remotePath": "/home/deploy/order-tracking-staging",
            "remoteEnv": "staging",
            "healthPort": 5006,
            "healthPath": "/ready",
        }
    }
    resolved = local_build_service.resolve_env_compose_config(cfg, "SIT")
    assert resolved["composeFile"] == "docker-compose.staging.yml"
    assert resolved["remoteEnv"] == "staging"


def test_resolve_env_compose_config_missing_raises():
    try:
        local_build_service.resolve_env_compose_config({"PROD": {}}, "SIT")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "SIT" in str(exc)


def test_slugify():
    assert local_build_service.slugify("Order Tracking Service") == "order-tracking-service"
