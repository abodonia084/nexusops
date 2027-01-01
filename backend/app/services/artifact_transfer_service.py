"""SFTP artifact upload to target hosts (local-first deploy)."""
from __future__ import annotations

import shlex
from pathlib import Path

import paramiko


def upload_file(
    client: paramiko.SSHClient,
    local_path: str | Path,
    remote_path: str,
    *,
    emit=None,
    deployment_id: str | None = None,
) -> None:
    """Upload a local file to the remote host via SFTP."""
    local = Path(local_path)
    if not local.is_file():
        raise FileNotFoundError(f"Local artifact not found: {local}")

    def _log(line: str) -> None:
        if emit and deployment_id:
            emit(deployment_id, line)

    _log(f"[UPLOAD] Uploading {local.name} ({local.stat().st_size // 1024} KiB) → {remote_path}")

    remote_dir = remote_path.rsplit("/", 1)[0] if "/" in remote_path else ""
    if remote_dir:
        client.exec_command(f"mkdir -p {shlex.quote(remote_dir)}", timeout=30)

    sftp = client.open_sftp()
    try:
        sftp.put(str(local), remote_path)
    finally:
        sftp.close()

    _log(f"[UPLOAD] Transfer complete: {remote_path}")


def upload_tree(
    client: paramiko.SSHClient,
    local_dir: str | Path,
    remote_dir: str,
    *,
    emit=None,
    deployment_id: str | None = None,
) -> int:
    """Recursively upload a directory tree via SFTP. Returns file count."""
    local = Path(local_dir)
    if not local.is_dir():
        raise FileNotFoundError(f"Local directory not found: {local}")

    def _log(line: str) -> None:
        if emit and deployment_id:
            emit(deployment_id, line)

    client.exec_command(f"mkdir -p {shlex.quote(remote_dir)}", timeout=60)
    sftp = client.open_sftp()
    count = 0
    try:
        for path in sorted(local.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(local).as_posix()
            remote_path = f"{remote_dir.rstrip('/')}/{rel}"
            remote_parent = remote_path.rsplit("/", 1)[0]
            if remote_parent:
                client.exec_command(f"mkdir -p {shlex.quote(remote_parent)}", timeout=30)
            sftp.put(str(path), remote_path)
            count += 1
    finally:
        sftp.close()

    _log(f"[UPLOAD] Synced {count} file(s) from {local.name}/ → {remote_dir}")
    return count
