"""Real build/deploy engine (Phase 5 + local-first artifact deploy).

Supports two strategies (``applications.deploy_strategy``):

* **local_build_artifact** / **docker_compose** — git clone + docker compose build on the
  **operator machine**, SFTP artifact upload, remote ``deploy.sh --artifact``.
* **remote_git_build** — legacy path: SSH → git clone on target → docker build → docker run.

stdout/stderr is streamed line-by-line into ``log_broker``; WebSocket relays it live.
"""
from __future__ import annotations

import re
import shlex
import time
from pathlib import Path

import paramiko

from app.core.database import SessionLocal
from app.models.audit import AuditLog
from app.models.deployment import Deployment
from app.services import deploy_runtime, local_build_service, server_service
from app.services.artifact_transfer_service import upload_file, upload_tree
from app.services.log_broker import log_broker
from app.services.ssh_client import HostKeyMismatchError

HEALTH_PROBE_RETRIES = deploy_runtime.HEALTH_PROBE_RETRIES
HEALTH_PROBE_DELAY_S = deploy_runtime.HEALTH_PROBE_DELAY_S

LOCAL_STRATEGIES = frozenset({"local_build_artifact", "docker_compose"})


def _slug(name: str) -> str:
    slug = re.sub(r"[^a-z0-9_.-]+", "-", name.lower()).strip("-")
    return slug or "app"


def _normalize_remote_shell_scripts(client: paramiko.SSHClient, deployment_id: str, scripts_dir: str) -> None:
    """Strip CRLF and ensure execute bit on remote deploy scripts."""
    cmd = (
        f"find {shlex.quote(scripts_dir)} -name '*.sh' -type f "
        f"-exec sed -i 's/\\r$//' {{}} + "
        f"-exec chmod +x {{}} + 2>/dev/null || true"
    )
    _run_remote(client, deployment_id, cmd, timeout=120)


def _sync_deploy_bundle(
    client: paramiko.SSHClient,
    *,
    workspace: Path,
    remote_root: str,
    compose_file: str,
    deployment_id: str,
) -> None:
    """Push deploy/scripts + compose file from the cloned repo to the target host."""
    deploy_local = workspace / "deploy"
    if deploy_local.is_dir():
        _emit(deployment_id, "[UPLOAD] Syncing deploy/ bundle from cloned repository…")
        upload_tree(
            client,
            deploy_local,
            f"{remote_root.rstrip('/')}/deploy",
            emit=_emit,
            deployment_id=deployment_id,
        )
        _normalize_remote_shell_scripts(
            client, deployment_id, f"{remote_root.rstrip('/')}/deploy/scripts"
        )

    compose_local = workspace / compose_file
    if compose_local.is_file():
        remote_compose = f"{remote_root.rstrip('/')}/{compose_file}"
        upload_file(
            client,
            compose_local,
            remote_compose,
            emit=_emit,
            deployment_id=deployment_id,
        )


def apply_git_credentials(repository_url: str) -> str:
    from app.config import settings

    token = settings.GIT_CREDENTIALS_TOKEN
    if not token or not repository_url.startswith("https://"):
        return repository_url
    return f"https://x-access-token:{token}@{repository_url[len('https://'):]}"


def _emit(deployment_id: str, line: str) -> None:
    log_broker.append(deployment_id, line)


def _run_remote(
    client: paramiko.SSHClient,
    deployment_id: str,
    command: str,
    *,
    timeout: int = 600,
) -> int:
    _, stdout, _ = client.exec_command(command, get_pty=True, timeout=timeout)
    for raw in iter(stdout.readline, ""):
        line = raw.rstrip("\n")
        if line:
            _emit(deployment_id, line)
    return stdout.channel.recv_exit_status()


def _set_status(db, dep: Deployment, status: str, *, duration_ms: int | None = None) -> None:
    dep.status = status
    if duration_ms is not None:
        dep.duration_ms = duration_ms
    db.add(dep)
    db.commit()


def _audit(db, *, dep: Deployment, action: str, details: str) -> None:
    db.add(
        AuditLog(
            user_id="system",
            username=dep.deployed_by,
            role="System",
            action=action,
            resource=f"Deployment: {dep.id}",
            details=details,
            ip_address="engine",
        )
    )
    db.commit()


def _persist_commit(db, dep: Deployment, meta: dict[str, str | None]) -> None:
    if meta.get("commit_hash"):
        dep.commit_hash = meta["commit_hash"]
    if meta.get("commit_message"):
        dep.commit_message = meta["commit_message"]
    if meta.get("author"):
        dep.author = meta["author"]
    db.add(dep)
    db.commit()


def run_pipeline(deployment_id: str) -> None:
    did = str(deployment_id)
    db = SessionLocal()
    started = time.monotonic()
    try:
        from app.repositories.deployment_repo import deployment_repo

        dep = deployment_repo.get_with_relations(db, deployment_id)
        if dep is None:
            log_broker.finish(did, "Failed")
            return

        app = dep.application
        server = dep.server
        if app is None or server is None:
            _emit(did, "[ERROR] Application or target server no longer exists.")
            _set_status(db, dep, "Failed")
            log_broker.finish(did, "Failed")
            return

        strategy = (app.deploy_strategy or "local_build_artifact").lower()
        _set_status(db, dep, "Running")
        _emit(did, f"[PIPELINE_INIT] Deployment {did} starting.")
        _emit(did, f"[PIPELINE_INIT] App '{app.name}' → {server.name} ({dep.environment}).")
        _emit(did, f"[PIPELINE_INIT] Strategy: {strategy}. Ref: {dep.git_ref_type}/{dep.git_ref_value}.")

        if strategy in LOCAL_STRATEGIES:
            _run_local_artifact_pipeline(db, dep, did, started)
        else:
            _run_remote_git_pipeline(db, dep, did, started)
    except Exception as exc:
        _emit(did, f"[FATAL] Pipeline error: {exc}")
        try:
            dep = db.query(Deployment).filter(Deployment.id == deployment_id).first()
            if dep is not None and dep.status not in ("Success", "Failed"):
                _set_status(db, dep, "Failed", duration_ms=int((time.monotonic() - started) * 1000))
        except Exception:
            pass
        log_broker.finish(did, "Failed")
    finally:
        db.close()


def _run_local_artifact_pipeline(db, dep: Deployment, did: str, started: float) -> None:
    from app.config import settings

    app = dep.application
    server = dep.server
    assert app is not None and server is not None

    if not settings.LOCAL_DOCKER_ENABLED:
        _emit(did, "[ERROR] LOCAL_DOCKER_ENABLED=false — cannot build on operator machine.")
        _fail(db, dep, did, started)
        return

    try:
        env_cfg = local_build_service.resolve_env_compose_config(app.compose_config, dep.environment)
    except ValueError as exc:
        _emit(did, f"[ERROR] {exc}")
        _fail(db, dep, did, started)
        return

    if not app.artifact_config:
        _emit(did, "[ERROR] Application artifact_config is required for local_build_artifact deploys.")
        _fail(db, dep, did, started)
        return

    workspace: Path | None = None
    try:
        workspace = local_build_service.prepare_workspace(settings.DEPLOY_WORKSPACE_DIR)
        _emit(did, f"[VCS] Local workspace: {workspace}")
        _emit(did, "[VCS] Cloning on operator machine (VPN/git from laptop, not target host).")

        source_repos = env_cfg.get("sourceRepositories") or env_cfg.get("source_repositories")
        if source_repos:
            resolved_sources = []
            for entry in source_repos:
                item = dict(entry)
                if item.get("url"):
                    item["url"] = apply_git_credentials(str(item["url"]))
                elif item.get("repositoryUrl"):
                    item["url"] = apply_git_credentials(str(item["repositoryUrl"]))
                resolved_sources.append(item)
            code, meta = local_build_service.clone_source_repositories(
                workspace=workspace,
                sources=resolved_sources,
                git_ref_value=dep.git_ref_value,
                deployment_id=did,
                emit=_emit,
                git_executable=settings.GIT_EXECUTABLE,
                git_ssl_verify=settings.GIT_SSL_VERIFY,
            )
        else:
            repo_url = apply_git_credentials(app.repository_url)
            code, meta = local_build_service.clone_repository(
                workspace=workspace,
                repository_url=repo_url,
                git_ref_type=dep.git_ref_type,
                git_ref_value=dep.git_ref_value,
                deployment_id=did,
                emit=_emit,
                git_executable=settings.GIT_EXECUTABLE,
                git_ssl_verify=settings.GIT_SSL_VERIFY,
            )
        if code != 0:
            _emit(did, "[VCS] Local git clone failed.")
            _fail(db, dep, did, started)
            return
        _persist_commit(db, dep, meta)

        deploy_bundle = env_cfg.get("deployBundlePath") or env_cfg.get("deploy_bundle_path")
        if deploy_bundle:
            try:
                local_build_service.materialize_deploy_bundle(
                    workspace,
                    deploy_bundle,
                    deployment_id=did,
                    emit=_emit,
                )
            except OSError as exc:
                _emit(did, f"[VCS] Deploy bundle copy failed: {exc}")
                _fail(db, dep, did, started)
                return

        build_env = deploy_runtime.load_runtime_env_vars(db, app.id, dep.environment)
        services = env_cfg.get("services") or ["backend", "frontend"]
        compose_file = env_cfg["composeFile"]
        compose_project = env_cfg.get("composeProject") or local_build_service.slugify(app.name)

        _emit(did, f"[BUILD] docker compose build on operator machine ({len(services)} service(s)).")
        code = local_build_service.compose_build(
            workspace=workspace,
            compose_file=compose_file,
            compose_project=compose_project,
            services=services,
            build_env=build_env,
            deployment_id=did,
            emit=_emit,
            docker_executable=settings.DOCKER_EXECUTABLE,
        )
        if code != 0:
            _emit(did, "[BUILD] Local docker compose build failed.")
            _fail(db, dep, did, started)
            return

        archive_path = local_build_service.export_compose_artifact(
            workspace=workspace,
            artifact_config=app.artifact_config,
            deployment_id=did,
            emit=_emit,
            docker_executable=settings.DOCKER_EXECUTABLE,
        )
        archive_name = app.artifact_config.get("archiveName") or archive_path.name
        remote_root = env_cfg["remotePath"].rstrip("/")
        artifact_subdir = (env_cfg.get("artifactRemoteSubdir") or "").strip("/")
        if artifact_subdir:
            remote_archive = f"{remote_root}/{artifact_subdir}/{archive_name}"
            artifact_arg = f"{artifact_subdir}/{archive_name}"
        else:
            remote_archive = f"{remote_root}/{archive_name}"
            artifact_arg = archive_name

        _emit(did, f"[SSH] Connecting to {server.ip_address}:{server.ssh_port} as '{server.ssh_username}'…")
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
            _fail(db, dep, did, started)
            return
        _emit(did, "[SSH] Connected. Handshake verified.")

        try:
            _sync_deploy_bundle(
                client,
                workspace=workspace,
                remote_root=remote_root,
                compose_file=str(compose_file),
                deployment_id=did,
            )

            upload_file(
                client,
                archive_path,
                remote_archive,
                emit=_emit,
                deployment_id=did,
            )

            remote_env = env_cfg["remoteEnv"]
            deploy_script = env_cfg.get("remoteDeployScript") or "./deploy/scripts/deploy.sh"
            services_csv = ",".join(services)
            deploy_cmd = (
                f"cd {shlex.quote(remote_root)} && "
                f"chmod +x {shlex.quote(deploy_script)} 2>/dev/null || true && "
                f"{shlex.quote(deploy_script)} "
                f"--env {shlex.quote(remote_env)} "
                f"--artifact {shlex.quote(artifact_arg)} "
                f"--services {shlex.quote(services_csv)} "
                f"--skip-health"
            )
            _emit(did, f"[COMPOSE] {deploy_cmd}")
            if _run_remote(client, did, deploy_cmd, timeout=900) != 0:
                _emit(did, "[COMPOSE] Remote deploy script failed.")
                _fail(db, dep, did, started)
                return

            health_port = env_cfg.get("healthPort") or app.published_port
            health_path = env_cfg.get("healthPath") or app.health_check_url or "/ready"
            if health_port and health_path:
                healthy = deploy_runtime.http_readiness_probe(
                    client,
                    did,
                    health_path=str(health_path),
                    published_port=int(health_port),
                    emit=_emit,
                )
            else:
                _emit(did, "[HEALTH] No health port configured — skipping HTTP probe.")
                healthy = True

            if not healthy:
                _emit(did, f"[HEALTH] Readiness check failed after {HEALTH_PROBE_RETRIES} attempts.")
                _fail(db, dep, did, started)
                return

            duration_ms = int((time.monotonic() - started) * 1000)
            _set_status(db, dep, "Success", duration_ms=duration_ms)
            _emit(did, f"[SUCCESS] Deployment live. Completed in {duration_ms / 1000:.1f}s.")
            _audit(
                db,
                dep=dep,
                action="DEPLOYMENT_SUCCEEDED",
                details=(
                    f"Local-build artifact deploy of {app.name} to {server.name} "
                    f"({dep.environment}) in {duration_ms}ms."
                ),
            )
            log_broker.finish(did, "Success")
        finally:
            client.close()
    finally:
        if workspace is not None:
            local_build_service.cleanup_workspace(workspace)


def _run_remote_git_pipeline(db, dep: Deployment, did: str, started: float) -> None:
    app = dep.application
    server = dep.server
    assert app is not None and server is not None

    slug = _slug(app.name)
    env_slug = dep.environment.lower()
    workspace = f"/tmp/opsdeck/{slug}-{did[:8]}"
    image = f"opsdeck/{slug}:{did[:8]}"
    container = f"{slug}-{env_slug}"
    dockerfile = app.dockerfile_location or "./Dockerfile"

    _emit(did, f"[SSH] Connecting to {server.ip_address}:{server.ssh_port} as '{server.ssh_username}'…")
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
        _fail(db, dep, did, started)
        return
    _emit(did, "[SSH] Connected. Handshake verified.")

    try:
        _emit(did, f"[VCS] Preparing workspace {workspace} on target host…")
        if _run_remote(client, did, f"rm -rf {workspace} && mkdir -p {workspace}") != 0:
            _emit(did, "[VCS] Failed to prepare workspace.")
            _fail(db, dep, did, started)
            return

        if dep.git_ref_type == "branch":
            repo_url = apply_git_credentials(app.repository_url)
            clone = (
                f"git clone --depth 50 --branch {dep.git_ref_value} "
                f"{repo_url} {workspace}"
            )
        else:
            clone = f"git clone {apply_git_credentials(app.repository_url)} {workspace}"
        _emit(did, f"[VCS] {clone}")
        if _run_remote(client, did, clone) != 0:
            _emit(did, "[VCS] git clone failed on target host.")
            _fail(db, dep, did, started)
            return

        if dep.git_ref_type in ("tag", "commit"):
            if _run_remote(client, did, f"cd {workspace} && git checkout {dep.git_ref_value}") != 0:
                _emit(did, f"[VCS] Could not check out {dep.git_ref_value}.")
                _fail(db, dep, did, started)
                return

        _resolve_commit(client, db, dep, did, workspace)

        build = f"cd {workspace} && docker build -f {dockerfile} -t {image} ."
        _emit(did, f"[BUILD] {build}")
        if _run_remote(client, did, build) != 0:
            _emit(did, "[BUILD] docker build failed.")
            _fail(db, dep, did, started)
            return

        runtime_env = deploy_runtime.load_runtime_env_vars(db, app.id, dep.environment)
        _emit(did, f"[DEPLOY] Injecting {len(runtime_env)} environment variable(s).")
        _emit(did, f"[DEPLOY] Replacing container '{container}'…")
        _run_remote(client, did, f"docker rm -f {container} || true")
        run_args = {
            "container": container,
            "image": image,
            "published_port": app.published_port,
            "container_port": app.container_port,
            "env_vars": runtime_env,
        }
        run = deploy_runtime.build_docker_run_command(**run_args)
        run_display = deploy_runtime.build_docker_run_command(**run_args, mask_env=True)
        _emit(did, f"[DEPLOY] {run_display}")
        if _run_remote(client, did, run) != 0:
            _emit(did, "[DEPLOY] docker run failed.")
            _fail(db, dep, did, started)
            return

        healthy = deploy_runtime.health_probe(
            client,
            did,
            container,
            health_check_url=app.health_check_url,
            published_port=app.published_port,
            emit=_emit,
        )
        if not healthy:
            _emit(did, f"[HEALTH] Container not healthy after {HEALTH_PROBE_RETRIES} attempts.")
            _fail(db, dep, did, started)
            return

        duration_ms = int((time.monotonic() - started) * 1000)
        _set_status(db, dep, "Success", duration_ms=duration_ms)
        _emit(did, f"[SUCCESS] Deployment live. Completed in {duration_ms / 1000:.1f}s.")
        _audit(
            db,
            dep=dep,
            action="DEPLOYMENT_SUCCEEDED",
            details=f"Deployed {app.name} to {server.name} ({dep.environment}) in {duration_ms}ms.",
        )
        log_broker.finish(did, "Success")
    finally:
        client.close()


def _resolve_commit(client, db, dep: Deployment, did: str, workspace: str) -> None:
    try:
        _, out, _ = client.exec_command(
            f"cd {workspace} && git rev-parse HEAD && "
            f"git log -1 --pretty=%s && git log -1 --pretty=%an",
            timeout=30,
        )
        parts = out.read().decode("utf-8", errors="replace").strip().splitlines()
        if parts:
            dep.commit_hash = parts[0][:40]
            if len(parts) > 1:
                dep.commit_message = parts[1]
            if len(parts) > 2:
                dep.author = parts[2]
            db.add(dep)
            db.commit()
            _emit(did, f"[VCS] Resolved commit {dep.commit_hash[:8]} — {dep.commit_message or ''}")
    except Exception as exc:
        _emit(did, f"[VCS] Could not resolve commit metadata: {exc}")


def _fail(db, dep: Deployment, did: str, started: float) -> None:
    duration_ms = int((time.monotonic() - started) * 1000)
    _set_status(db, dep, "Failed", duration_ms=duration_ms)
    _audit(
        db,
        dep=dep,
        action="DEPLOYMENT_FAILED",
        details=f"Pipeline failed after {duration_ms}ms.",
    )
    log_broker.finish(did, "Failed")


def rebuild_rollback_image(
    client: paramiko.SSHClient,
    *,
    deployment_id: str,
    target: Deployment,
    app,
    image: str,
) -> bool:
    """Rebuild a missing rollback image from the target deployment commit."""
    did = str(deployment_id)
    workspace = f"/tmp/opsdeck/rollback-{str(target.id)[:8]}"
    dockerfile = app.dockerfile_location or "./Dockerfile"
    repo_url = apply_git_credentials(app.repository_url)

    _emit(did, f"[ROLLBACK_BUILD] Rebuilding image {image} from {target.commit_hash[:8]}…")
    if _run_remote(client, did, f"rm -rf {workspace} && mkdir -p {workspace}") != 0:
        return False
    clone = f"git clone --depth 50 {repo_url} {workspace}"
    if _run_remote(client, did, clone) != 0:
        return False
    if _run_remote(client, did, f"cd {workspace} && git checkout {target.commit_hash}") != 0:
        return False
    build = f"cd {workspace} && docker build -f {dockerfile} -t {image} ."
    return _run_remote(client, did, build) == 0
