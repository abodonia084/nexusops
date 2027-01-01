"""Paramiko helpers for remote host operations during project import."""
from __future__ import annotations

import os
import sys
from typing import Callable

try:
    import paramiko
except ImportError:
    paramiko = None  # type: ignore[assignment]


def _require_paramiko() -> None:
    if paramiko is None:
        print("Install paramiko: pip install paramiko", file=sys.stderr)
        sys.exit(1)


def connect(
    *,
    host: str,
    username: str,
    password: str | None = None,
    key_path: str | None = None,
    port: int = 22,
) -> "paramiko.SSHClient":
    _require_paramiko()
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    kwargs: dict = {"hostname": host, "port": port, "username": username, "timeout": 60}
    if key_path and os.path.isfile(key_path):
        kwargs["key_filename"] = key_path
    elif password:
        kwargs["password"] = password
    else:
        key = os.getenv("NEXUSOPS_SSH_KEY_PATH")
        if key and os.path.isfile(key):
            kwargs["key_filename"] = key
        else:
            raise RuntimeError("Set PROJECT_SSH_PASSWORD or NEXUSOPS_SSH_KEY_PATH for SSH auth")
    client.connect(**kwargs)
    return client


def run(client: "paramiko.SSHClient", command: str, *, check: bool = True) -> tuple[int, str, str]:
    _require_paramiko()
    _, stdout, stderr = client.exec_command(command, timeout=600)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    code = stdout.channel.recv_exit_status()
    if check and code != 0:
        raise RuntimeError(f"Remote command failed ({code}): {command}\n{err or out}")
    return code, out, err


def upload_tree(
    client: "paramiko.SSHClient",
    local_dir: str,
    remote_dir: str,
    *,
    progress: Callable[[str], None] | None = None,
) -> None:
    _require_paramiko()
    from pathlib import Path

    sftp = client.open_sftp()

    def _mkdir_p(path: str) -> None:
        parts = path.strip("/").split("/")
        cur = ""
        for part in parts:
            cur = f"{cur}/{part}"
            try:
                sftp.stat(cur)
            except OSError:
                sftp.mkdir(cur)

    local = Path(local_dir)
    if not local.is_dir():
        raise FileNotFoundError(local_dir)
    _mkdir_p(remote_dir)
    for item in local.rglob("*"):
        rel = item.relative_to(local).as_posix()
        remote_path = f"{remote_dir.rstrip('/')}/{rel}" if rel != "." else remote_dir
        if item.is_dir():
            try:
                sftp.stat(remote_path)
            except OSError:
                sftp.mkdir(remote_path)
        else:
            if progress:
                progress(str(item))
            parent = "/".join(remote_path.split("/")[:-1])
            if parent:
                _mkdir_p(parent)
            sftp.put(str(item), remote_path)
    sftp.close()


def remove_remote_path(client: "paramiko.SSHClient", remote_path: str) -> None:
    run(client, f"rm -rf {remote_path!s}")
