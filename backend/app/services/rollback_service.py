"""Rollback execution engine (Phase 8).

Rollback reuses the Phase 5 deployment log stream and deployment status
machine. A rollback request creates a new deployment row with
``git_ref_type='rollback'`` and this service swaps the target host's container
back to the image tag created by the prior successful deployment.
"""
import shlex
import time

import paramiko

from app.core.database import SessionLocal
from app.models.audit import AuditLog
from app.models.deployment import Deployment
from app.services import deploy_runtime, deploy_service, server_service
from app.services.log_broker import log_broker
from app.services.ssh_client import HostKeyMismatchError


def _emit(deployment_id: str, line: str) -> None:
    log_broker.append(deployment_id, line)


def _run_remote(client: paramiko.SSHClient, deployment_id: str, command: str, *, timeout: int = 300) -> int:
    _, stdout, _ = client.exec_command(command, get_pty=True, timeout=timeout)
    for raw in iter(stdout.readline, ""):
        line = raw.rstrip("\n")
        if line:
            _emit(deployment_id, line)
    return stdout.channel.recv_exit_status()


def _audit(db, *, dep: Deployment, action: str, details: str) -> None:
    db.add(
        AuditLog(
            user_id="system",
            username=dep.deployed_by,
            role="System",
            action=action,
            resource=f"Deployment: {dep.id}",
            details=details,
            ip_address="rollback-engine",
        )
    )
    db.commit()


def run_rollback(rollback_deployment_id: str, target_deployment_id: str) -> None:
    did = str(rollback_deployment_id)
    db = SessionLocal()
    started = time.monotonic()
    try:
        from app.repositories.deployment_repo import deployment_repo

        rollback = deployment_repo.get_with_relations(db, rollback_deployment_id)
        target = deployment_repo.get_with_relations(db, target_deployment_id)
        if rollback is None or target is None:
            log_broker.finish(did, "Failed")
            return

        app = rollback.application
        server = rollback.server
        if app is None or server is None:
            _emit(did, "[ERROR] Application or target server no longer exists.")
            deploy_service._set_status(db, rollback, "Failed")
            log_broker.finish(did, "Failed")
            return

        deploy_service._set_status(db, rollback, "Running")
        _emit(did, f"[ROLLBACK_INIT] Rollback {did} starting.")
        _emit(did, f"[ROLLBACK_INIT] Target deployment {target.id} ({target.commit_hash[:8]}).")
        _emit(did, f"[ROLLBACK_INIT] App '{app.name}' → {server.name} ({rollback.environment}).")

        strategy = (app.deploy_strategy or "local_build_artifact").lower()
        if strategy in deploy_service.LOCAL_STRATEGIES:
            _run_local_first_rollback(db, rollback, target, did, started)
            return

        try:
            client, _ = server_service.open_ssh_client(
                ip_address=server.ip_address,
                port=server.ssh_port,
                username=server.ssh_username,
                encrypted_key=server.ssh_encrypted_key,
                expected_fingerprint=server.ssh_host_key_fingerprint,
            )
        except (paramiko.SSHException, OSError, ValueError, TimeoutError, HostKeyMismatchError) as exc:
            _emit(did, f"[SSH] Connection failed: {exc}")
            _fail(db, rollback, did, started)
            return

        try:
            slug = deploy_service._slug(app.name)
            env_slug = rollback.environment.lower()
            container = f"{slug}-{env_slug}"
            image = f"opsdeck/{slug}:{str(target.id)[:8]}"

            _emit(did, f"[DOCKER] Verifying rollback image {image} exists…")
            if _run_remote(client, did, f"docker image inspect {shlex.quote(image)} >/dev/null 2>&1") != 0:
                _emit(did, "[DOCKER] Rollback image not found — attempting rebuild from target commit…")
                if not deploy_service.rebuild_rollback_image(
                    client,
                    deployment_id=did,
                    target=target,
                    app=app,
                    image=image,
                ):
                    _emit(did, "[DOCKER] Failed to rebuild rollback image on target host.")
                    _fail(db, rollback, did, started)
                    return

            runtime_env = deploy_runtime.load_runtime_env_vars(db, app.id, rollback.environment)
            _emit(did, f"[DOCKER] Injecting {len(runtime_env)} environment variable(s).")
            _emit(did, f"[DOCKER] Replacing container '{container}' with image '{image}'…")
            _run_remote(client, did, f"docker rm -f {shlex.quote(container)} || true")
            run_args = {
                "container": container,
                "image": image,
                "published_port": app.published_port,
                "container_port": app.container_port,
                "env_vars": runtime_env,
            }
            run = deploy_runtime.build_docker_run_command(**run_args)
            run_display = deploy_runtime.build_docker_run_command(**run_args, mask_env=True)
            _emit(did, f"[DOCKER] {run_display}")
            if _run_remote(client, did, run) != 0:
                _emit(did, "[DOCKER] Failed to start rollback container.")
                _fail(db, rollback, did, started)
                return

            if not deploy_runtime.health_probe(
                client,
                did,
                container,
                health_check_url=app.health_check_url,
                published_port=app.published_port,
                emit=_emit,
            ):
                _emit(did, "[HEALTH] Rollback container failed health probe.")
                _fail(db, rollback, did, started)
                return

            duration_ms = int((time.monotonic() - started) * 1000)
            deploy_service._set_status(db, rollback, "Success", duration_ms=duration_ms)
            _emit(did, f"[SUCCESS] Rollback completed in {duration_ms / 1000:.1f}s.")
            _audit(
                db,
                dep=rollback,
                action="ROLLBACK_SUCCEEDED",
                details=f"Rolled {app.name} back to deployment {target.id} ({target.commit_hash[:8]}).",
            )
            log_broker.finish(did, "Success")
        finally:
            client.close()
    except Exception as exc:
        _emit(did, f"[FATAL] Rollback error: {exc}")
        try:
            dep = db.query(Deployment).filter(Deployment.id == rollback_deployment_id).first()
            if dep is not None and dep.status not in ("Success", "Failed"):
                deploy_service._set_status(db, dep, "Failed", duration_ms=int((time.monotonic() - started) * 1000))
        except Exception:
            pass
        log_broker.finish(did, "Failed")
    finally:
        db.close()


def _run_local_first_rollback(db, rollback: Deployment, target: Deployment, did: str, started: float) -> None:
    """Re-run the local-build artifact pipeline at the target deployment's commit."""
    app = rollback.application
    if app is None:
        _emit(did, "[ERROR] Application no longer exists.")
        _fail(db, rollback, did, started)
        return

    commit = (target.commit_hash or "").strip()
    if commit and commit != "pending":
        rollback.git_ref_type = "commit"
        rollback.git_ref_value = commit
    elif target.git_ref_type != "rollback":
        rollback.git_ref_type = target.git_ref_type
        rollback.git_ref_value = target.git_ref_value
    else:
        _emit(did, "[ERROR] Target deployment has no checkout ref to rebuild.")
        _fail(db, rollback, did, started)
        return

    db.add(rollback)
    db.commit()

    _emit(
        did,
        f"[ROLLBACK_INIT] Local-first rollback — rebuilding {rollback.git_ref_type}/"
        f"{rollback.git_ref_value[:12]} on operator machine.",
    )
    deploy_service._run_local_artifact_pipeline(db, rollback, did, started)


def _fail(db, dep: Deployment, did: str, started: float) -> None:
    duration_ms = int((time.monotonic() - started) * 1000)
    deploy_service._set_status(db, dep, "Failed", duration_ms=duration_ms)
    _audit(
        db,
        dep=dep,
        action="ROLLBACK_FAILED",
        details=f"Rollback failed after {duration_ms}ms.",
    )
    log_broker.finish(did, "Failed")
