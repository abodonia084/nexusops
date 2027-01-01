"""Shared deploy/rollback runtime helpers (Remediation Phase 1).

Builds ``docker run`` commands with port mappings and decrypted env injection,
and performs HTTP or container-state health probes over SSH.
"""
from __future__ import annotations

import shlex
import time
from uuid import UUID

import paramiko
from sqlalchemy.orm import Session

from app.repositories.env_variable_repo import env_variable_repo
from app.services.secrets_service import decrypt

HEALTH_PROBE_RETRIES = 3
HEALTH_PROBE_DELAY_S = 1.5


def load_runtime_env_vars(
    db: Session,
    application_id: UUID | str,
    environment: str,
) -> dict[str, str]:
    """Load decrypted env vars for an app/environment scope."""
    variables = env_variable_repo.get_scoped(db, application_id, environment)
    result: dict[str, str] = {}
    for var in variables:
        value = var.env_value
        if var.type == "Secret":
            value = decrypt(var.env_value)
        result[var.env_key] = value
    return result


def build_docker_run_command(
    *,
    mask_env: bool = False,
    container: str,
    image: str,
    published_port: int | None = None,
    container_port: int | None = None,
    env_vars: dict[str, str] | None = None,
) -> str:
    """Assemble a safe ``docker run`` command for remote execution.

    ``mask_env`` hides env values, for the copy shown in deployment logs.
    """
    parts = [
        "docker run -d --restart unless-stopped",
        f"--name {shlex.quote(container)}",
    ]

    if published_port is not None:
        internal = container_port if container_port is not None else published_port
        parts.append(f"-p {published_port}:{internal}")

    for key, value in sorted((env_vars or {}).items()):
        shown = "***" if mask_env else value
        parts.append(f"-e {shlex.quote(f'{key}={shown}')}")

    parts.append(shlex.quote(image))
    return " ".join(parts)


def _container_state_probe(
    client: paramiko.SSHClient,
    container: str,
    emit,
    deployment_id: str,
) -> bool:
    for attempt in range(1, HEALTH_PROBE_RETRIES + 1):
        emit(deployment_id, f"[HEALTH] Container state probe {attempt}/{HEALTH_PROBE_RETRIES}…")
        try:
            _, out, _ = client.exec_command(
                f"docker inspect -f '{{{{.State.Running}}}}|{{{{.State.Restarting}}}}' "
                f"{shlex.quote(container)}",
                timeout=15,
            )
            state = out.read().decode("utf-8", errors="replace").strip()
            running, _, restarting = state.partition("|")
            if running == "true" and restarting != "true":
                emit(deployment_id, "[HEALTH] Container is up and stable.")
                return True
            emit(
                deployment_id,
                f"[HEALTH] Not ready (running={running}, restarting={restarting}).",
            )
        except Exception as exc:
            emit(deployment_id, f"[HEALTH] Probe error: {exc}")
        if attempt < HEALTH_PROBE_RETRIES:
            time.sleep(HEALTH_PROBE_DELAY_S)
    return False


def _http_health_probe(
    client: paramiko.SSHClient,
    *,
    deployment_id: str,
    health_check_url: str,
    published_port: int,
    emit,
) -> bool:
    path = health_check_url if health_check_url.startswith("/") else f"/{health_check_url}"
    url = f"http://127.0.0.1:{published_port}{path}"

    for attempt in range(1, HEALTH_PROBE_RETRIES + 1):
        emit(deployment_id, f"[HEALTH] HTTP probe {url} attempt {attempt}/{HEALTH_PROBE_RETRIES}…")
        try:
            cmd = (
                f"curl -sf -o /dev/null -w '%{{http_code}}' --max-time 5 "
                f"{shlex.quote(url)} 2>/dev/null || echo '000'"
            )
            _, out, _ = client.exec_command(cmd, timeout=10)
            status_code = out.read().decode("utf-8", errors="replace").strip()
            if status_code in {"200", "204"}:
                emit(deployment_id, f"[HEALTH] HTTP probe succeeded ({status_code}).")
                return True
            emit(deployment_id, f"[HEALTH] HTTP probe returned {status_code or 'no response'}.")
        except Exception as exc:
            emit(deployment_id, f"[HEALTH] HTTP probe error: {exc}")
        if attempt < HEALTH_PROBE_RETRIES:
            time.sleep(HEALTH_PROBE_DELAY_S)
    return False


def http_readiness_probe(
    client: paramiko.SSHClient,
    deployment_id: str,
    *,
    health_path: str,
    published_port: int,
    emit,
) -> bool:
    """HTTP readiness probe only (compose deploy — no single container name)."""
    return _http_health_probe(
        client,
        deployment_id=deployment_id,
        health_check_url=health_path,
        published_port=published_port,
        emit=emit,
    )


def health_probe(
    client: paramiko.SSHClient,
    deployment_id: str,
    container: str,
    *,
    health_check_url: str | None,
    published_port: int | None,
    emit,
) -> bool:
    """Probe deployment health via HTTP when configured, else container state."""
    if health_check_url and published_port:
        if _http_health_probe(
            client,
            deployment_id=deployment_id,
            health_check_url=health_check_url,
            published_port=published_port,
            emit=emit,
        ):
            return True
        emit(deployment_id, "[HEALTH] HTTP probe failed; falling back to container state check.")

    return _container_state_probe(client, container, emit, deployment_id)
