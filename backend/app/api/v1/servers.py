from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.audit import AuditLog
from app.models.user import User
from app.repositories.server_repo import server_repo
from app.schemas.server import (
    ServerCreate,
    ServerListResponse,
    ServerResponse,
    ServerUpdate,
    SSHTestResponse,
)
from app.services.metrics_service import derive_status
from app.services.secrets_service import encrypt
from app.services.server_service import test_ssh_connection

router = APIRouter(prefix="/servers", tags=["Servers"])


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


@router.get("", response_model=ServerListResponse)
def list_servers(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),  # all authenticated roles
) -> ServerListResponse:
    servers = server_repo.list(db, limit=500)
    return ServerListResponse(
        servers=[ServerResponse.from_orm_model(s) for s in servers],
        total=len(servers),
    )


@router.post("", response_model=ServerResponse, status_code=status.HTTP_201_CREATED)
def create_server(
    payload: ServerCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> ServerResponse:
    if server_repo.get_by_ip(db, payload.ip_address):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"A server with IP '{payload.ip_address}' is already registered.",
        )
    if server_repo.get_by_hostname(db, payload.hostname):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"A server with hostname '{payload.hostname}' is already registered.",
        )

    server = server_repo.create(
        db,
        {
            "name": payload.name,
            "description": payload.description,
            "hostname": payload.hostname,
            "ip_address": payload.ip_address,
            "ssh_port": payload.ssh_port,
            "ssh_username": payload.ssh_username,
            "ssh_encrypted_key": encrypt(payload.ssh_private_key),
            "environment": payload.environment,
            "tags": payload.tags,
        },
    )

    _audit(
        db,
        user=current_user,
        action="CREATE_SERVER",
        resource=f"Server: {server.name}",
        details=(
            f"Registered host {server.ip_address}:{server.ssh_port} "
            f"for environment {server.environment}."
        ),
        ip_address=_client_ip(request),
    )
    return ServerResponse.from_orm_model(server)


@router.put("/{server_id}", response_model=ServerResponse)
def update_server(
    server_id: UUID,
    payload: ServerUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> ServerResponse:
    server = server_repo.get(db, server_id)
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found.")

    updates: dict = {}

    if payload.name is not None:
        updates["name"] = payload.name
    if payload.description is not None:
        updates["description"] = payload.description
    if payload.hostname is not None:
        if payload.hostname != server.hostname:
            existing = server_repo.get_by_hostname(db, payload.hostname)
            if existing and str(existing.id) != str(server_id):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"A server with hostname '{payload.hostname}' is already registered.",
                )
        updates["hostname"] = payload.hostname
    if payload.ip_address is not None:
        if payload.ip_address != server.ip_address:
            existing = server_repo.get_by_ip(db, payload.ip_address)
            if existing and str(existing.id) != str(server_id):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"A server with IP '{payload.ip_address}' is already registered.",
                )
            updates["ssh_host_key_fingerprint"] = None
        updates["ip_address"] = payload.ip_address
    if payload.ssh_port is not None:
        if payload.ssh_port != server.ssh_port:
            updates["ssh_host_key_fingerprint"] = None
        updates["ssh_port"] = payload.ssh_port
    if payload.ssh_username is not None:
        updates["ssh_username"] = payload.ssh_username
    if payload.ssh_private_key is not None:
        updates["ssh_encrypted_key"] = encrypt(payload.ssh_private_key)
    if payload.environment is not None:
        updates["environment"] = payload.environment
    if payload.tags is not None:
        updates["tags"] = payload.tags
    if payload.status is not None:
        updates["status"] = payload.status

    server = server_repo.update(db, server, updates)

    _audit(
        db,
        user=current_user,
        action="UPDATE_SERVER",
        resource=f"Server: {server.name}",
        details=f"Updated server configuration. Fields changed: {', '.join(updates.keys())}.",
        ip_address=_client_ip(request),
    )
    return ServerResponse.from_orm_model(server)


@router.delete("/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_server(
    server_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),  # Admin-only per §10.3
) -> None:
    server = server_repo.get(db, server_id)
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found.")

    if server_repo.has_exclusive_apps(db, server_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Cannot decommission: one or more applications rely exclusively on "
                "this server and would be left without a compute host."
            ),
        )

    server_name = server.name
    server_ip = server.ip_address
    server_env = server.environment

    server_repo.delete(db, server)

    _audit(
        db,
        user=current_user,
        action="DELETE_SERVER",
        resource=f"Server: {server_name}",
        details=f"Decommissioned server IP {server_ip} from environment {server_env}.",
        ip_address=_client_ip(request),
    )


@router.post("/{server_id}/test-ssh", response_model=SSHTestResponse)
def test_server_ssh(
    server_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> SSHTestResponse:
    server = server_repo.get(db, server_id)
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found.")

    result = test_ssh_connection(
        hostname=server.hostname,
        ip_address=server.ip_address,
        port=server.ssh_port,
        username=server.ssh_username,
        encrypted_key=server.ssh_encrypted_key,
        expected_fingerprint=server.ssh_host_key_fingerprint,
    )

    _audit(
        db,
        user=current_user,
        action="TEST_SSH",
        resource=f"Server: {server.name}",
        details=(
            f"SSH diagnostics {'OK' if result['ssh_connected'] else 'FAILED'}: "
            f"{result['message']}"
        ),
        ip_address=_client_ip(request),
    )

    if not result["ssh_connected"]:
        server_repo.mark_offline(db, server)
        status_code = (
            status.HTTP_403_FORBIDDEN
            if "host key mismatch" in result["message"].lower()
            else status.HTTP_504_GATEWAY_TIMEOUT
        )
        raise HTTPException(
            status_code=status_code,
            detail=result["message"] or "SSH connection timed out.",
        )

    metric_updates = {
        "status": derive_status(
            result.get("cpu", 0.0), result.get("ram", 0.0), result.get("disk", 0.0)
        ),
        "docker_status": "Running" if result["docker_installed"] else "Not Installed",
        "cpu_usage_pct": result.get("cpu", 0.0),
        "ram_usage_pct": result.get("ram", 0.0),
        "disk_usage_pct": result.get("disk", 0.0),
        "uptime": result.get("uptime", "Unknown"),
    }
    if result.get("host_key_fingerprint") and not server.ssh_host_key_fingerprint:
        metric_updates["ssh_host_key_fingerprint"] = result["host_key_fingerprint"]

    server_repo.update(db, server, metric_updates)

    return SSHTestResponse(
        server_id=server.id,
        ssh_connected=result["ssh_connected"],
        latency_ms=result["latency_ms"],
        docker_installed=result["docker_installed"],
        status=result["message"],
        host_key_fingerprint=result.get("host_key_fingerprint"),
        host_key_trusted=result.get("host_key_trusted", False),
    )
