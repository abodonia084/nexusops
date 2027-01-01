"""Credentials must never reach deployment logs."""
from app.config import settings
from app.core.redaction import redact
from app.services import deploy_service, local_build_service
from app.services.deploy_runtime import build_docker_run_command
from app.services.log_broker import log_broker


def test_redact_masks_url_credentials_and_token(monkeypatch):
    monkeypatch.setattr(settings, "GIT_CREDENTIALS_TOKEN", "example-token")
    assert redact("clone https://user:pw@git.example.com/a.git") == (
        "clone https://***@git.example.com/a.git"
    )
    assert redact("bad example-token here") == "bad *** here"
    assert redact("https://git.example.com/a.git") == "https://git.example.com/a.git"


def test_git_token_not_in_deploy_log(monkeypatch, tmp_path, db_engine):
    monkeypatch.setattr(settings, "GIT_CREDENTIALS_TOKEN", "example-token")
    did = "redaction-test"
    local_build_service.clone_repository(
        workspace=local_build_service.prepare_workspace(tmp_path),
        repository_url=deploy_service.apply_git_credentials("https://127.0.0.1:1/x.git"),
        git_ref_type="branch",
        git_ref_value="main",
        deployment_id=did,
        emit=log_broker.append,
    )
    lines, _, _, _ = log_broker.snapshot(did, 0)
    assert any("git clone" in line for line in lines)
    assert not any("example-token" in line for line in lines)


def test_docker_run_display_hides_env_values():
    args = {"container": "web", "image": "web:1", "env_vars": {"DB_PASSWORD": "hunter2"}}
    assert "hunter2" in build_docker_run_command(**args)
    shown = build_docker_run_command(**args, mask_env=True)
    assert "hunter2" not in shown and "DB_PASSWORD=***" in shown
