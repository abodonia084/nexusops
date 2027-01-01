"""Local build pipeline: git clone + docker compose build + artifact export.

Runs on the operator machine (NexusOps backend host), not on the target SSH server.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import tarfile
import tempfile
from pathlib import Path
from typing import Callable

EmitFn = Callable[[str, str], None]


def _run_command(
    cmd: list[str],
    *,
    cwd: str | Path | None = None,
    env: dict[str, str] | None = None,
    deployment_id: str,
    emit: EmitFn,
    tag: str,
    timeout: int = 3600,
) -> int:
    """Run a subprocess, streaming merged stdout/stderr to the log broker."""
    display = " ".join(cmd)
    emit(deployment_id, f"[{tag}] {display}")

    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)

    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd) if cwd else None,
        env=merged_env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        stripped = line.rstrip("\n").replace("\x00", "")
        if stripped:
            emit(deployment_id, f"[{tag}] {stripped}")

    try:
        return proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        proc.kill()
        emit(deployment_id, f"[{tag}] Command timed out after {timeout}s.")
        return 124


def prepare_workspace(base_dir: str | Path | None = None) -> Path:
    """Create a fresh temp workspace directory."""
    root = Path(base_dir) if base_dir else Path(tempfile.gettempdir()) / "nexusops-deploy"
    root.mkdir(parents=True, exist_ok=True)
    workspace = Path(tempfile.mkdtemp(prefix="build-", dir=root))
    return workspace


def cleanup_workspace(workspace: Path) -> None:
    """Remove a temp workspace (best-effort)."""
    shutil.rmtree(workspace, ignore_errors=True)


def _git_cmd(git_executable: str, *args: str, ssl_verify: bool = True) -> list[str]:
    cmd = [git_executable]
    if not ssl_verify:
        cmd.extend(["-c", "http.sslVerify=false"])
    cmd.extend(args)
    return cmd


def clone_repository(
    *,
    workspace: Path,
    repository_url: str,
    git_ref_type: str,
    git_ref_value: str,
    deployment_id: str,
    emit: EmitFn,
    git_executable: str = "git",
    git_ssl_verify: bool = True,
) -> tuple[int, dict[str, str | None]]:
    """Clone and checkout the requested ref locally. Returns exit code + commit metadata."""
    clone_cmd: list[str]
    if git_ref_type == "branch":
        clone_cmd = _git_cmd(
            git_executable,
            "clone",
            "--depth",
            "50",
            "--branch",
            git_ref_value,
            repository_url,
            str(workspace),
            ssl_verify=git_ssl_verify,
        )
    else:
        clone_cmd = _git_cmd(
            git_executable, "clone", repository_url, str(workspace), ssl_verify=git_ssl_verify
        )

    code = _run_command(clone_cmd, deployment_id=deployment_id, emit=emit, tag="VCS")
    if code != 0:
        return code, {}

    if git_ref_type in ("tag", "commit"):
        code = _run_command(
            _git_cmd(git_executable, "checkout", git_ref_value, ssl_verify=git_ssl_verify),
            cwd=workspace,
            deployment_id=deployment_id,
            emit=emit,
            tag="VCS",
        )
        if code != 0:
            return code, {}

    meta = resolve_commit_metadata(workspace, git_executable=git_executable)
    if meta.get("commit_hash"):
        emit(
            deployment_id,
            f"[VCS] Resolved commit {meta['commit_hash'][:8]} — {meta.get('commit_message') or ''}",
        )
    return 0, meta


def clone_into_directory(
    *,
    target: Path,
    repository_url: str,
    branch: str,
    deployment_id: str,
    emit: EmitFn,
    git_executable: str = "git",
    git_ssl_verify: bool = True,
) -> int:
    """Clone a single repository into target directory (created fresh)."""
    if target.exists():
        shutil.rmtree(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    clone_cmd = _git_cmd(
        git_executable,
        "clone",
        "--depth",
        "50",
        "--branch",
        branch,
        repository_url,
        str(target),
        ssl_verify=git_ssl_verify,
    )
    return _run_command(clone_cmd, deployment_id=deployment_id, emit=emit, tag="VCS")


def clone_source_repositories(
    *,
    workspace: Path,
    sources: list[dict],
    git_ref_value: str,
    deployment_id: str,
    emit: EmitFn,
    git_executable: str = "git",
    git_ssl_verify: bool = True,
) -> tuple[int, dict[str, str | None]]:
    """Clone multiple service repos as sibling directories under workspace."""
    if not sources:
        raise ValueError("sourceRepositories must contain at least one entry.")

    first_dir: Path | None = None
    for index, entry in enumerate(sources):
        url = entry.get("url") or entry.get("repositoryUrl")
        if not url:
            raise ValueError(f"sourceRepositories[{index}] missing url")
        directory = entry.get("directory") or entry.get("dir") or f"repo-{index}"
        branch = entry.get("branch") or entry.get("ref") or git_ref_value
        target = workspace / directory
        emit(deployment_id, f"[VCS] Cloning {directory} ({branch})…")
        code = clone_into_directory(
            target=target,
            repository_url=str(url),
            branch=str(branch),
            deployment_id=deployment_id,
            emit=emit,
            git_executable=git_executable,
            git_ssl_verify=git_ssl_verify,
        )
        if code != 0:
            return code, {}
        if first_dir is None:
            first_dir = target

    meta = resolve_commit_metadata(first_dir or workspace, git_executable=git_executable)
    if meta.get("commit_hash"):
        emit(
            deployment_id,
            f"[VCS] Primary commit {meta['commit_hash'][:8]} — {meta.get('commit_message') or ''}",
        )
    return 0, meta


def materialize_deploy_bundle(
    workspace: Path,
    bundle_path: str | Path,
    *,
    deployment_id: str,
    emit: EmitFn,
) -> None:
    """Copy a local deploy/ tree into the build workspace (skips heavy export artifacts)."""
    src = Path(bundle_path)
    if not src.is_dir():
        raise FileNotFoundError(f"Deploy bundle not found: {src}")
    dest = workspace / "deploy"
    if dest.exists():
        shutil.rmtree(dest)

    def _ignore(_dir: str, names: list[str]) -> set[str]:
        skip = {"exports", "__pycache__", ".pytest_cache", "node_modules"}
        ignored = {n for n in names if n in skip or n.endswith(('.tar', '.tar.gz', '.zip'))}
        return ignored

    shutil.copytree(src, dest, ignore=_ignore)
    emit(deployment_id, f"[VCS] Deploy bundle materialized from {src}")


def resolve_commit_metadata(
    workspace: Path,
    *,
    git_executable: str = "git",
) -> dict[str, str | None]:
    """Read HEAD commit hash, message, and author from a local checkout."""
    try:
        result = subprocess.run(
            [
                git_executable,
                "-C",
                str(workspace),
                "log",
                "-1",
                "--pretty=format:%H%n%s%n%an",
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        parts = result.stdout.strip().splitlines()
        if not parts:
            return {}
        return {
            "commit_hash": parts[0][:40],
            "commit_message": parts[1] if len(parts) > 1 else None,
            "author": parts[2] if len(parts) > 2 else None,
        }
    except (OSError, subprocess.SubprocessError):
        return {}


def compose_build(
    *,
    workspace: Path,
    compose_file: str,
    compose_project: str,
    services: list[str],
    build_env: dict[str, str],
    deployment_id: str,
    emit: EmitFn,
    docker_executable: str = "docker",
) -> int:
    """Build selected compose services on the local Docker daemon."""
    cmd = [
        docker_executable,
        "compose",
        "-f",
        compose_file,
        "-p",
        compose_project,
        "build",
        *services,
    ]
    return _run_command(
        cmd,
        cwd=workspace,
        env=build_env,
        deployment_id=deployment_id,
        emit=emit,
        tag="BUILD",
    )


def export_compose_artifact(
    *,
    workspace: Path,
    artifact_config: dict,
    deployment_id: str,
    emit: EmitFn,
    docker_executable: str = "docker",
) -> Path:
    """Save compose images to tar files and pack into a single .tar.gz archive."""
    export_dir = workspace / "docker-exports"
    export_dir.mkdir(exist_ok=True)

    images = artifact_config.get("images") or []
    if not images:
        raise ValueError("artifact_config.images is required for local_build_artifact deploys.")

    tar_files: list[str] = []
    for entry in images:
        image = entry["image"]
        tar_name = entry["tarFile"]
        tar_path = export_dir / tar_name
        code = _run_command(
            [docker_executable, "save", image, "-o", str(tar_path)],
            deployment_id=deployment_id,
            emit=emit,
            tag="PACK",
        )
        if code != 0:
            raise RuntimeError(f"docker save failed for {image}")
        tar_files.append(tar_name)

    archive_name = artifact_config.get("archiveName") or "deploy-images.tar.gz"
    archive_path = export_dir / archive_name

    emit(deployment_id, f"[PACK] Creating archive {archive_name}…")
    with tarfile.open(archive_path, "w:gz") as archive:
        for name in tar_files:
            archive.add(export_dir / name, arcname=name)

    emit(deployment_id, f"[PACK] Artifact ready ({archive_path.stat().st_size // 1024} KiB).")
    return archive_path


def resolve_env_compose_config(compose_config: dict | None, environment: str) -> dict:
    """Pick per-environment compose settings from the application JSON config."""
    if not compose_config:
        raise ValueError("Application compose_config is required for local_build_artifact deploys.")

    env_key = environment.upper()
    cfg = compose_config.get(env_key) or compose_config.get(environment)
    if not cfg:
        raise ValueError(
            f"No compose_config entry for environment '{environment}'. "
            f"Keys: {sorted(compose_config.keys())}"
        )
    required = ("composeFile", "remotePath", "remoteEnv")
    missing = [k for k in required if not cfg.get(k)]
    if missing:
        raise ValueError(f"compose_config.{env_key} missing: {', '.join(missing)}")
    return cfg


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9_.-]+", "-", name.lower()).strip("-")
    return slug or "app"
