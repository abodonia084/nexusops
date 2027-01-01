"""Docker Resources router (Phase 6).

Live container/image/volume/network control over the target host's Docker
daemon (via ``docker_service`` over SSH). Nothing here is persisted — every call
queries the host live.

RBAC (security_architecture.md §10.3):
    list containers/images/volumes/networks ... all roles
    start / stop / restart .................... Admin / DevOps
    purge container / prune ................... Admin only
    log tail ................................. all roles
"""
import re
import asyncio
import queue
import threading
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect, status
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.config import settings

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.audit import AuditLog
from app.models.server import Server
from app.models.user import User
from app.repositories.server_repo import server_repo
from app.schemas.docker import (
    ContainerActionRequest,
    ContainerActionResponse,
    ContainerListResponse,
    ContainerLogsResponse,
    ImageListResponse,
    NetworkListResponse,
    PruneRequest,
    PruneResponse,
    ImageRemoveResponse,
    VolumeListResponse,
)
from app.services import docker_service
from app.services.docker_service import DockerServiceError

router = APIRouter(prefix="/servers", tags=["Docker Resources"])

# Docker object names: start alphanumeric, then [a-zA-Z0-9_.-]. Validated before
# the value ever reaches the (shlex-quoted) remote command — defence in depth.
_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]*$")
_IMAGE_REF_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$")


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


def _get_server(db: Session, server_id: UUID) -> Server:
    server = server_repo.get(db, server_id)
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found.")
    return server


def _valid_name(name: str) -> str:
    if not _NAME_RE.match(name):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid container name.",
        )
    return name


def _valid_image_ref(image_ref: str) -> str:
    ref = image_ref.strip()
    if not ref or not _IMAGE_REF_RE.match(ref):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid image reference.",
        )
    return ref


def _docker_error(exc: DockerServiceError) -> HTTPException:
    """Map a service-layer failure to the right gateway status."""
    return HTTPException(
        status_code=status.HTTP_504_GATEWAY_TIMEOUT
        if exc.timeout
        else status.HTTP_502_BAD_GATEWAY,
        detail=exc.message,
    )


# --------------------------------------------------------------------------- #
# Read endpoints (all authenticated roles)
# --------------------------------------------------------------------------- #


@router.get("/{server_id}/docker/containers", response_model=ContainerListResponse)
def list_containers(
    server_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ContainerListResponse:
    server = _get_server(db, server_id)
    try:
        containers = docker_service.list_containers(server)
    except DockerServiceError as exc:
        raise _docker_error(exc)
    return ContainerListResponse(containers=containers, total=len(containers))


@router.get("/{server_id}/docker/images", response_model=ImageListResponse)
def list_images(
    server_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ImageListResponse:
    server = _get_server(db, server_id)
    try:
        images = docker_service.list_images(server)
    except DockerServiceError as exc:
        raise _docker_error(exc)
    return ImageListResponse(images=images, total=len(images))


@router.get("/{server_id}/docker/volumes", response_model=VolumeListResponse)
def list_volumes(
    server_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> VolumeListResponse:
    server = _get_server(db, server_id)
    try:
        volumes = docker_service.list_volumes(server)
    except DockerServiceError as exc:
        raise _docker_error(exc)
    return VolumeListResponse(volumes=volumes, total=len(volumes))


@router.get("/{server_id}/docker/networks", response_model=NetworkListResponse)
def list_networks(
    server_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> NetworkListResponse:
    server = _get_server(db, server_id)
    try:
        networks = docker_service.list_networks(server)
    except DockerServiceError as exc:
        raise _docker_error(exc)
    return NetworkListResponse(networks=networks, total=len(networks))


@router.get(
    "/{server_id}/docker/containers/{container_name}/logs",
    response_model=ContainerLogsResponse,
)
def container_logs(
    server_id: UUID,
    container_name: str,
    tail: int = Query(docker_service.LOG_TAIL_DEFAULT, ge=1, le=docker_service.LOG_TAIL_MAX),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ContainerLogsResponse:
    server = _get_server(db, server_id)
    name = _valid_name(container_name)
    try:
        lines = docker_service.container_logs(server, name, tail)
    except DockerServiceError as exc:
        raise _docker_error(exc)
    return ContainerLogsResponse(container_name=name, lines=lines)


@router.websocket("/{server_id}/docker/containers/{container_name}/logs/ws")
async def container_logs_stream(
    websocket: WebSocket,
    server_id: UUID,
    container_name: str,
) -> None:
    """Stream container logs over WebSocket using ``docker logs -f``."""
    token = websocket.query_params.get("token")
    if not _ws_token_valid(token):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    from app.core.database import SessionLocal

    db = SessionLocal()
    try:
        server = _get_server(db, server_id)
        name = _valid_name(container_name)
    except HTTPException:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    finally:
        db.close()

    await websocket.accept()
    log_queue: queue.Queue[str | None] = queue.Queue(maxsize=500)
    stop = threading.Event()

    def _reader() -> None:
        reader_db = SessionLocal()
        try:
            host = _get_server(reader_db, server_id)
            for line in docker_service.iter_container_log_lines(host, name, tail=100):
                if stop.is_set():
                    break
                log_queue.put(line)
        except DockerServiceError as exc:
            log_queue.put(f"[ERROR] {exc.message}")
        except Exception as exc:
            log_queue.put(f"[ERROR] {exc}")
        finally:
            reader_db.close()
            log_queue.put(None)

    thread = threading.Thread(target=_reader, daemon=True)
    thread.start()
    try:
        while True:
            try:
                line = await asyncio.to_thread(log_queue.get, True, 1.0)
            except queue.Empty:
                if not thread.is_alive():
                    break
                continue
            if line is None:
                break
            await websocket.send_text(line)
    except WebSocketDisconnect:
        stop.set()
        return
    finally:
        stop.set()
        try:
            await websocket.close()
        except RuntimeError:
            pass


def _ws_token_valid(token: Optional[str]) -> bool:
    if not token:
        return False
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload.get("type") == "access" and payload.get("sub") is not None
    except JWTError:
        return False


# --------------------------------------------------------------------------- #
# Control endpoints (Admin / DevOps)
# --------------------------------------------------------------------------- #


@router.post(
    "/{server_id}/docker/containers/{container_name}/action",
    response_model=ContainerActionResponse,
)
def container_action(
    server_id: UUID,
    container_name: str,
    payload: ContainerActionRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> ContainerActionResponse:
    server = _get_server(db, server_id)
    name = _valid_name(container_name)
    try:
        result = docker_service.container_action(server, name, payload.action)
    except DockerServiceError as exc:
        _audit(
            db,
            user=current_user,
            action=f"DOCKER_CONTAINER_{payload.action.upper()}",
            resource=f"Container: {name} @ {server.name}",
            details=f"FAILED to {payload.action} container '{name}': {exc.message}",
            ip_address=_client_ip(request),
        )
        raise _docker_error(exc)

    _audit(
        db,
        user=current_user,
        action=f"DOCKER_CONTAINER_{payload.action.upper()}",
        resource=f"Container: {name} @ {server.name}",
        details=f"Dispatched '{payload.action}' to container '{name}' on {server.name}.",
        ip_address=_client_ip(request),
    )
    return ContainerActionResponse(**result)


# --------------------------------------------------------------------------- #
# Destructive endpoints (Admin only)
# --------------------------------------------------------------------------- #


@router.delete(
    "/{server_id}/docker/containers/{container_name}",
    response_model=ContainerActionResponse,
)
def remove_container(
    server_id: UUID,
    container_name: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),  # purge — Admin only
) -> ContainerActionResponse:
    server = _get_server(db, server_id)
    name = _valid_name(container_name)
    try:
        result = docker_service.remove_container(server, name)
    except DockerServiceError as exc:
        raise _docker_error(exc)

    _audit(
        db,
        user=current_user,
        action="DOCKER_CONTAINER_DELETE",
        resource=f"Container: {name} @ {server.name}",
        details=f"Purged container '{name}' from {server.name}.",
        ip_address=_client_ip(request),
    )
    return ContainerActionResponse(**result)


@router.delete(
    "/{server_id}/docker/images/{image_ref:path}",
    response_model=ImageRemoveResponse,
)
def remove_image(
    server_id: UUID,
    image_ref: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),
) -> ImageRemoveResponse:
    server = _get_server(db, server_id)
    ref = _valid_image_ref(image_ref)
    try:
        result = docker_service.remove_image(server, ref)
    except DockerServiceError as exc:
        raise _docker_error(exc)

    _audit(
        db,
        user=current_user,
        action="DOCKER_IMAGE_DELETE",
        resource=f"Image: {ref} @ {server.name}",
        details=f"Removed image '{ref}' from {server.name}.",
        ip_address=_client_ip(request),
    )
    return ImageRemoveResponse(**result)


@router.post("/{server_id}/docker/prune", response_model=PruneResponse)
def prune_resources(
    server_id: UUID,
    payload: PruneRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),  # prune — Admin only
) -> PruneResponse:
    server = _get_server(db, server_id)
    try:
        result = docker_service.prune(server, payload.resource)
    except DockerServiceError as exc:
        raise _docker_error(exc)

    _audit(
        db,
        user=current_user,
        action="DOCKER_PRUNE",
        resource=f"Server: {server.name}",
        details=f"Pruned {payload.resource} on {server.name}. {result['message']}",
        ip_address=_client_ip(request),
    )
    return PruneResponse(**result)
