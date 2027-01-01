"""Deployments router (Phase 5): history, trigger, and live WebSocket logs.

Permission for triggering is **Admin/DevOps only** (PRD §2.5 — resolved this way
over the §10.3 Developer-included reading because a deploy is more privileged
than an app/secret write). History and the live log stream are open to all
authenticated roles.
"""
import asyncio
from typing import Optional
from uuid import UUID

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.config import settings
from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.audit import AuditLog
from app.models.deployment import Deployment
from app.models.user import User
from app.repositories.application_repo import application_repo
from app.repositories.deployment_repo import deployment_repo
from app.repositories.server_repo import server_repo
from app.schemas.deployment import (
    DeploymentListResponse,
    DeploymentLogsResponse,
    DeploymentRollback,
    DeploymentResponse,
    DeploymentTrigger,
    DeploymentTriggerResponse,
)
from app.services import deploy_service, rollback_service
from app.services.log_broker import log_broker

router = APIRouter(prefix="/deployments", tags=["Deployments"])

_PLACEHOLDER_COMMIT = "pending"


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


@router.get("", response_model=DeploymentListResponse)
def list_deployments(
    application_id: Optional[UUID] = Query(None, alias="applicationId"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),  # all authenticated roles
) -> DeploymentListResponse:
    if application_id is not None:
        deployments = deployment_repo.list_for_app(db, application_id)
    else:
        deployments = deployment_repo.get_history(db)
    return DeploymentListResponse(
        deployments=[DeploymentResponse.from_orm_model(d) for d in deployments],
        total=len(deployments),
    )


@router.get("/{deployment_id}/logs", response_model=DeploymentLogsResponse)
def get_deployment_logs(
    deployment_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> DeploymentLogsResponse:
    """Return persisted pipeline log lines (survives API restart)."""
    dep = deployment_repo.get_with_relations(db, deployment_id)
    if dep is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deployment not found.")

    lines = log_broker.get_persisted_lines(str(deployment_id))
    if not lines and dep.log_text:
        lines = dep.log_text.splitlines()

    finished = dep.status in {"Success", "Failed", "Rolled Back"}
    return DeploymentLogsResponse(
        deployment_id=dep.id,
        lines=lines,
        status=dep.status,
        finished=finished,
    )


@router.post(
    "/trigger",
    response_model=DeploymentTriggerResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def trigger_deployment(
    payload: DeploymentTrigger,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),  # PRD §2.5
) -> DeploymentTriggerResponse:
    app = application_repo.get_with_servers(db, payload.application_id)
    if app is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Application not found."
        )

    server = server_repo.get(db, payload.server_id)
    if server is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Target server not found."
        )

    # The server must be one this application is mapped to.
    if str(payload.server_id) not in {str(s.id) for s in app.servers}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Server '{server.name}' is not mapped to application '{app.name}'.",
        )

    if payload.environment not in (app.environments or []):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Application '{app.name}' is not configured for the "
                f"{payload.environment} environment."
            ),
        )

    deployment = Deployment(
        application_id=payload.application_id,
        server_id=payload.server_id,
        environment=payload.environment,
        status="Pending",
        git_ref_type=payload.git_ref_type,
        git_ref_value=payload.git_ref_value,
        commit_hash=_PLACEHOLDER_COMMIT,
        deployed_by=current_user.email,
    )
    db.add(deployment)
    db.commit()
    db.refresh(deployment)

    deployment_id = str(deployment.id)
    log_broker.create(deployment_id)

    _audit(
        db,
        user=current_user,
        action="TRIGGER_DEPLOYMENT",
        resource=f"App: {app.name} / Server: {server.name}",
        details=(
            f"Triggered {payload.git_ref_type} deploy of '{payload.git_ref_value}' "
            f"to {payload.environment}. Deployment {deployment_id}."
        ),
        ip_address=_client_ip(request),
    )

    # Fire the real pipeline after the response is returned.
    background_tasks.add_task(deploy_service.run_pipeline, deployment_id)

    return DeploymentTriggerResponse(
        deployment_id=deployment.id,
        status="Pending",
        log_stream_url=f"{settings.API_V1_STR}/deployments/logs/ws/{deployment_id}",
    )


@router.post(
    "/rollback",
    response_model=DeploymentTriggerResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def trigger_rollback(
    payload: DeploymentRollback,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> DeploymentTriggerResponse:
    target = deployment_repo.get_with_relations(db, payload.target_deployment_id)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target deployment not found.",
        )
    if target.status != "Success":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only successful deployments can be used as rollback targets.",
        )
    latest_success = deployment_repo.get_last_success(
        db, target.application_id, target.environment
    )
    if latest_success is not None and str(latest_success.id) == str(target.id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The selected deployment is already the latest successful release.",
        )

    rollback = Deployment(
        application_id=target.application_id,
        server_id=target.server_id,
        environment=target.environment,
        status="Pending",
        git_ref_type="rollback",
        git_ref_value=str(target.id),
        commit_hash=target.commit_hash,
        commit_message=f"ROLLBACK to {target.commit_hash[:8]} — {target.commit_message or ''}".strip(),
        author=target.author,
        deployed_by=current_user.email,
    )
    db.add(rollback)
    db.commit()
    db.refresh(rollback)

    rollback_id = str(rollback.id)
    log_broker.create(rollback_id)

    _audit(
        db,
        user=current_user,
        action="TRIGGER_ROLLBACK",
        resource=f"Deployment: {target.id}",
        details=(
            f"Triggered rollback deployment {rollback_id} to successful deployment "
            f"{target.id} ({target.commit_hash[:8]})."
        ),
        ip_address=_client_ip(request),
    )

    background_tasks.add_task(
        rollback_service.run_rollback,
        rollback_id,
        str(target.id),
    )

    return DeploymentTriggerResponse(
        deployment_id=rollback.id,
        status="Pending",
        log_stream_url=f"{settings.API_V1_STR}/deployments/logs/ws/{rollback_id}",
    )


@router.websocket("/logs/ws/{deployment_id}")
async def deployment_logs(websocket: WebSocket, deployment_id: UUID) -> None:
    """Stream live pipeline stdout for a deployment.

    Auth is via a ``?token=`` query param (browsers can't set the Authorization
    header on a WebSocket). All authenticated roles may read. The socket closes
    once the deployment reaches a terminal status.
    """
    token = websocket.query_params.get("token")
    if not _ws_token_valid(token):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()
    did = str(deployment_id)
    log_broker.create(did)
    sent = 0
    try:
        while True:
            new_lines, total, finished, run_status = log_broker.snapshot(did, sent)
            for line in new_lines:
                await websocket.send_text(line)
            sent = total
            if finished:
                await websocket.send_text(f"[STATUS] {run_status}")
                break
            await asyncio.sleep(0.3)
    except WebSocketDisconnect:
        return
    finally:
        try:
            await websocket.close()
        except RuntimeError:
            pass  # already closed


def _ws_token_valid(token: Optional[str]) -> bool:
    if not token:
        return False
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload.get("type") == "access" and payload.get("sub") is not None
    except JWTError:
        return False
