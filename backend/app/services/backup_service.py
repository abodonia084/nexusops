"""Real backup execution over SSH (Phase 8).

Backups run on a mapped application server as a FastAPI BackgroundTask. The
existing ``backups`` table stores durable history; the archive itself is written
to the target host under ``/tmp/nexusops-backups``.
"""
import re
import shlex
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID

import paramiko

from app.config import settings
from app.core.database import SessionLocal
from app.core.redaction import redact
from app.models.audit import AuditLog
from app.models.backup import BackupItem
from app.services import server_service

BACKUP_ROOT = "/tmp/nexusops-backups"
DEFAULT_TIMEOUT = 900


def _safe_slug(value: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_.-]+", "-", value).strip("-").lower()
    return slug or "backup"


def _run_remote(
    client: paramiko.SSHClient,
    command: str,
    *,
    timeout: int = DEFAULT_TIMEOUT,
) -> tuple[int, str]:
    _, stdout, stderr = client.exec_command(command, timeout=timeout)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    code = stdout.channel.recv_exit_status()
    return code, (out + ("\n" + err if err else "")).strip()


def _set_result(db, backup: BackupItem, *, status: str, size: str = "0 B") -> None:
    backup.status = status
    backup.size = size
    db.add(backup)
    db.commit()


def _audit(db, *, backup: BackupItem, action: str, details: str) -> None:
    db.add(
        AuditLog(
            user_id="system",
            username=backup.triggered_by,
            role="System",
            action=action,
            resource=f"Backup: {backup.id}",
            details=redact(details),
            ip_address="backup-engine",
        )
    )
    db.commit()


def run_backup(backup_id: UUID | str, server_id: UUID | str) -> None:
    """Execute one backup and persist ``Success``/``Failed``.

    This function never raises; all errors are captured on the backup row and in
    audit logs so the background task remains safe.
    """
    db = SessionLocal()
    started = time.monotonic()
    try:
        backup = db.query(BackupItem).filter(BackupItem.id == backup_id).first()
        if backup is None:
            return

        from app.repositories.application_repo import application_repo
        from app.repositories.server_repo import server_repo

        app = (
            application_repo.get_with_servers(db, backup.application_id)
            if backup.application_id
            else None
        )
        server = server_repo.get(db, server_id)
        if app is None or server is None:
            _set_result(db, backup, status="Failed")
            _audit(db, backup=backup, action="BACKUP_FAILED", details="Application or server missing.")
            return

        try:
            client, _ = server_service.open_ssh_client(
                ip_address=server.ip_address,
                port=server.ssh_port,
                username=server.ssh_username,
                encrypted_key=server.ssh_encrypted_key,
                expected_fingerprint=server.ssh_host_key_fingerprint,
            )
        except (paramiko.SSHException, OSError, ValueError, TimeoutError) as exc:
            _set_result(db, backup, status="Failed")
            _audit(db, backup=backup, action="BACKUP_FAILED", details=f"SSH connection failed: {exc}")
            return

        try:
            code, output = _run_remote(client, f"mkdir -p {shlex.quote(BACKUP_ROOT)}", timeout=30)
            if code != 0:
                raise RuntimeError(output or "Could not create backup directory.")

            archive = _archive_path(backup, app.name)
            if backup.type == "Database":
                command = _database_backup_command(backup, archive)
            else:
                command = _application_backup_command(app.repository_url, app.default_branch, archive)

            code, output = _run_remote(client, command)
            if code != 0:
                raise RuntimeError(output or "Backup command failed.")

            code, size = _run_remote(client, f"du -h {shlex.quote(archive)} | awk '{{print $1}}'", timeout=30)
            if code != 0 or not size.strip():
                size = "unknown"

            backup.server_id = server.id
            backup.artifact_path = archive
            backup.expires_at = datetime.now(timezone.utc) + timedelta(
                days=settings.BACKUP_RETENTION_DAYS
            )
            if settings.BACKUP_S3_ENABLED:
                sftp = client.open_sftp()
                try:
                    with sftp.open(archive, "rb") as remote:
                        artifact_bytes = remote.read()
                finally:
                    sftp.close()
                _upload_offsite_bytes(db, backup, artifact_bytes, archive.rsplit("/", 1)[-1])
            _set_result(db, backup, status="Success", size=size.strip().splitlines()[0])
            duration_ms = int((time.monotonic() - started) * 1000)
            _audit(
                db,
                backup=backup,
                action="BACKUP_SUCCEEDED",
                details=f"{backup.type} backup for {app.name} completed on {server.name} in {duration_ms}ms.",
            )
        except Exception as exc:
            _set_result(db, backup, status="Failed")
            _audit(db, backup=backup, action="BACKUP_FAILED", details=str(exc))
        finally:
            client.close()
    finally:
        db.close()


def _archive_path(backup: BackupItem, app_name: str) -> str:
    suffix = "dump" if backup.type == "Database" else "app"
    ext = "dump" if backup.type == "Database" else "tar.gz"
    return f"{BACKUP_ROOT}/{_safe_slug(app_name)}-{suffix}-{str(backup.id)[:8]}.{ext}"


def _database_backup_command(backup: BackupItem, archive: str) -> str:
    database = backup.database_name or f"{_safe_slug(backup.application_name or 'application')}_prod"
    return f"pg_dump -Fc -f {shlex.quote(archive)} {shlex.quote(database)}"


def _application_backup_command(repository_url: str, default_branch: str | None, archive: str) -> str:
    from app.services.deploy_service import apply_git_credentials

    workspace = f"/tmp/nexusops-backups/work-{_safe_slug(archive.rsplit('/', 1)[-1])}"
    branch = default_branch or "main"
    repo = shlex.quote(apply_git_credentials(repository_url))
    return (
        f"rm -rf {shlex.quote(workspace)} && "
        f"git clone --depth 1 --branch {shlex.quote(branch)} {repo} {shlex.quote(workspace)} && "
        f"tar -czf {shlex.quote(archive)} -C {shlex.quote(workspace)} . && "
        f"rm -rf {shlex.quote(workspace)}"
    )


def read_artifact_bytes(server_id: UUID | str, artifact_path: str) -> tuple[bytes, str]:
    """Download backup artifact bytes from the execution host over SFTP."""
    db = SessionLocal()
    try:
        from app.repositories.server_repo import server_repo

        server = server_repo.get(db, server_id)
        if server is None:
            raise FileNotFoundError("Execution server not found.")

        client, _ = server_service.open_ssh_client(
            ip_address=server.ip_address,
            port=server.ssh_port,
            username=server.ssh_username,
            encrypted_key=server.ssh_encrypted_key,
            expected_fingerprint=server.ssh_host_key_fingerprint,
        )
        try:
            sftp = client.open_sftp()
            try:
                with sftp.open(artifact_path, "rb") as remote:
                    data = remote.read()
            finally:
                sftp.close()
        finally:
            client.close()
        filename = artifact_path.rsplit("/", 1)[-1]
        return data, filename
    finally:
        db.close()


def run_restore(backup_id: UUID | str) -> None:
    """Restore a successful backup artifact on the execution host."""
    db = SessionLocal()
    try:
        backup = db.query(BackupItem).filter(BackupItem.id == backup_id).first()
        if backup is None or backup.status != "Success" or not backup.artifact_path or not backup.server_id:
            return

        from app.repositories.server_repo import server_repo

        server = server_repo.get(db, backup.server_id)
        if server is None:
            _audit(db, backup=backup, action="RESTORE_FAILED", details="Execution server missing.")
            return

        try:
            client, _ = server_service.open_ssh_client(
                ip_address=server.ip_address,
                port=server.ssh_port,
                username=server.ssh_username,
                encrypted_key=server.ssh_encrypted_key,
                expected_fingerprint=server.ssh_host_key_fingerprint,
            )
        except (paramiko.SSHException, OSError, ValueError, TimeoutError) as exc:
            _audit(db, backup=backup, action="RESTORE_FAILED", details=f"SSH connection failed: {exc}")
            return

        try:
            archive = shlex.quote(backup.artifact_path)
            if backup.type == "Database":
                database = shlex.quote(backup.database_name or "nexusops_restore")
                command = f"pg_restore --clean --if-exists -d {database} {archive}"
            else:
                target = shlex.quote(f"/tmp/nexusops-restore-{str(backup.id)[:8]}")
                command = f"mkdir -p {target} && tar -xzf {archive} -C {target}"

            code, output = _run_remote(client, command)
            if code != 0:
                raise RuntimeError(output or "Restore command failed.")

            _audit(
                db,
                backup=backup,
                action="RESTORE_SUCCEEDED",
                details=f"{backup.type} restore completed on {server.name}.",
            )
        except Exception as exc:
            _audit(db, backup=backup, action="RESTORE_FAILED", details=str(exc))
        finally:
            client.close()
    finally:
        db.close()


def _upload_offsite_bytes(db, backup: BackupItem, data: bytes, filename: str) -> None:
    try:
        from app.services import offsite_storage

        key = offsite_storage.build_object_key(backup_id=str(backup.id), filename=filename)
        uri = offsite_storage.upload_bytes(key=key, data=data)
        backup.offsite_uri = uri
        db.add(backup)
        db.commit()
    except Exception as exc:
        _audit(
            db,
            backup=backup,
            action="BACKUP_OFFSITE_FAILED",
            details=f"Offsite upload skipped: {exc}",
        )


def purge_expired_backups(*, delete_remote: bool = False) -> int:
    """Expire backup rows past ``expires_at`` and optionally delete remote artifacts."""
    db = SessionLocal()
    removed = 0
    try:
        from app.repositories.backup_repo import backup_repo
        from app.repositories.server_repo import server_repo

        expired = backup_repo.list_expired(db)
        for backup in expired:
            if settings.BACKUP_S3_ENABLED and settings.BACKUP_S3_DELETE_ON_EXPIRE and backup.offsite_uri:
                from app.services import offsite_storage

                offsite_storage.delete_object(uri=backup.offsite_uri)
            if delete_remote and backup.artifact_path and backup.server_id:
                server = server_repo.get(db, backup.server_id)
                if server is not None:
                    try:
                        client, _ = server_service.open_ssh_client(
                            ip_address=server.ip_address,
                            port=server.ssh_port,
                            username=server.ssh_username,
                            encrypted_key=server.ssh_encrypted_key,
                            expected_fingerprint=server.ssh_host_key_fingerprint,
                        )
                        try:
                            _run_remote(
                                client,
                                f"rm -f {shlex.quote(backup.artifact_path)}",
                                timeout=30,
                            )
                        finally:
                            client.close()
                    except (paramiko.SSHException, OSError, ValueError, TimeoutError):
                        pass
            backup.status = "Expired"
            db.add(backup)
            removed += 1
        if removed:
            db.commit()
        return removed
    finally:
        db.close()
