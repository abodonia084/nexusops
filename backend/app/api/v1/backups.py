"""Backup history and trigger API (Phase 8 + Remediation Phase 3)."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.audit import AuditLog
from app.models.backup import BackupItem
from app.models.user import User
from app.repositories.application_repo import application_repo
from app.repositories.backup_repo import backup_repo
from app.repositories.server_repo import server_repo
from app.schemas.backup import BackupListResponse, BackupResponse, BackupRestoreResponse, BackupTrigger
from app.services import backup_service

router = APIRouter(prefix="/backups", tags=["Backups"])


def _audit(
    db: Session,
    *,
    user: User,
    action: str,
    resource: str,
    details: str,
    ip_address: str,
) -> None:
    db.add(
        AuditLog(
            user_id=str(user.id),
            username=user.email,
            role=user.role,
            action=action,
            resource=resource,
            details=details,
            ip_address=ip_address,
        )
    )
    db.commit()


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.get("", response_model=BackupListResponse)
def list_backups(
    application_id: Optional[UUID] = Query(None, alias="applicationId"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> BackupListResponse:
    backups = backup_repo.list_history(db, application_id)
    return BackupListResponse(backups=backups, total=len(backups))


@router.post(
    "/trigger",
    response_model=BackupResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def trigger_backup(
    payload: BackupTrigger,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps", "Developer"])),
) -> BackupResponse:
    app = application_repo.get_with_servers(db, payload.application_id)
    if app is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    if payload.type == "Database" and not payload.database_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="databaseName is required for Database backups.",
        )

    if backup_repo.get_in_progress_for_app(db, app.id, for_update=True) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A backup is already in progress for '{app.name}'.",
        )

    target_server = None
    if payload.server_id:
        target_server = server_repo.get(db, payload.server_id)
        if target_server is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target server not found.")
        if str(target_server.id) not in {str(s.id) for s in app.servers}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Server '{target_server.name}' is not mapped to application '{app.name}'.",
            )
    elif app.servers:
        target_server = app.servers[0]

    if target_server is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Application '{app.name}' has no mapped server for backup execution.",
        )

    backup = BackupItem(
        application_id=app.id,
        application_name=app.name,
        database_name=payload.database_name if payload.type == "Database" else None,
        type=payload.type,
        size="0 B",
        status="In Progress",
        triggered_by=current_user.email,
    )
    db.add(backup)
    db.commit()
    db.refresh(backup)

    _audit(
        db,
        user=current_user,
        action="TRIGGER_BACKUP",
        resource=f"App: {app.name} / Server: {target_server.name}",
        details=f"Triggered {payload.type} backup {backup.id}.",
        ip_address=_client_ip(request),
    )

    background_tasks.add_task(backup_service.run_backup, backup.id, target_server.id)
    return backup


@router.get("/{backup_id}/download")
def download_backup(
    backup_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> Response:
    backup = backup_repo.get(db, backup_id)
    if backup is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup not found.")
    if backup.status != "Success" or not backup.artifact_path or not backup.server_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only successful backups with artifact metadata can be downloaded.",
        )

    try:
        data, filename = backup_service.read_artifact_bytes(backup.server_id, backup.artifact_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    _audit(
        db,
        user=current_user,
        action="DOWNLOAD_BACKUP",
        resource=f"Backup: {backup.id}",
        details=f"Downloaded artifact {filename}.",
        ip_address=_client_ip(request),
    )
    media_type = "application/octet-stream"
    if filename.endswith(".tar.gz"):
        media_type = "application/gzip"
    elif filename.endswith(".dump"):
        media_type = "application/x-postgresql"
    return Response(
        content=data,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/{backup_id}/restore",
    response_model=BackupRestoreResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def restore_backup(
    backup_id: UUID,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),
) -> BackupRestoreResponse:
    backup = backup_repo.get(db, backup_id)
    if backup is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup not found.")
    if backup.status != "Success" or not backup.artifact_path or not backup.server_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only successful backups with artifact metadata can be restored.",
        )

    _audit(
        db,
        user=current_user,
        action="TRIGGER_RESTORE",
        resource=f"Backup: {backup.id}",
        details=f"Queued restore for {backup.type} backup {backup.id}.",
        ip_address=_client_ip(request),
    )
    background_tasks.add_task(backup_service.run_restore, backup.id)
    return BackupRestoreResponse(backup_id=backup.id, status="Queued")
