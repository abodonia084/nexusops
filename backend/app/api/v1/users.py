"""User directory and role management API (Phase 9 + Remediation Phase 3)."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user, hash_password
from app.models.audit import AuditLog
from app.models.user import User
from app.repositories.user_repo import user_repo
from app.schemas.user import (
    UserCreate,
    UserListResponse,
    UserPasswordReset,
    UserResponse,
    UserRoleUpdate,
)

router = APIRouter(prefix="/users", tags=["Users"])

VALID_ROLES = {"Admin", "DevOps", "Developer", "Viewer"}


def _mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    if not domain:
        return "***"
    visible = local[:2] if len(local) > 2 else local[:1]
    return f"{visible}***@{domain}"


def _user_response(user: User, viewer: User) -> UserResponse:
    email = user.email
    if viewer.role not in {"Admin", "DevOps"} and str(user.id) != str(viewer.id):
        email = _mask_email(user.email)
    return UserResponse(
        id=user.id,
        username=user.username,
        email=email,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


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


@router.get("", response_model=UserListResponse)
def list_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserListResponse:
    users = user_repo.list_all(db)
    return UserListResponse(
        users=[_user_response(user, current_user) for user in users],
        total=len(users),
    )


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),
) -> User:
    if payload.role not in VALID_ROLES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid role '{payload.role}'.",
        )
    if user_repo.get_by_email(db, payload.email):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A user with this email already exists.",
        )
    if user_repo.get_by_username(db, payload.username):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A user with this username already exists.",
        )

    created = user_repo.create_user(
        db,
        username=payload.username,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
    )
    _audit(
        db,
        user=current_user,
        action="CREATE_USER",
        resource=f"User: {created.email}",
        details=f"Created user '{created.username}' with role {created.role}.",
        ip_address=_client_ip(request),
    )
    return created


@router.patch("/{user_id}/role", response_model=UserResponse)
def update_user_role(
    user_id: UUID,
    payload: UserRoleUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),
) -> User:
    if payload.role not in VALID_ROLES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid role '{payload.role}'.",
        )

    target = user_repo.get(db, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if str(target.id) == str(current_user.id) and payload.role != "Admin":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Administrators cannot demote their own active account.",
        )

    if target.role == payload.role:
        return target

    previous_role = target.role
    updated = user_repo.update_role(db, target, payload.role)

    _audit(
        db,
        user=current_user,
        action="UPDATE_USER_ROLE",
        resource=f"User: {updated.email}",
        details=f"Role changed from {previous_role} to {updated.role}.",
        ip_address=_client_ip(request),
    )
    return updated


@router.patch("/{user_id}/password", response_model=UserResponse)
def reset_user_password(
    user_id: UUID,
    payload: UserPasswordReset,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),
) -> User:
    target = user_repo.get(db, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if not target.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Cannot reset password for a deactivated user.",
        )

    updated = user_repo.update_password(db, target, hash_password(payload.password))
    _audit(
        db,
        user=current_user,
        action="RESET_USER_PASSWORD",
        resource=f"User: {updated.email}",
        details=f"Password reset for user '{updated.username}'.",
        ip_address=_client_ip(request),
    )
    return updated


@router.patch("/{user_id}/deactivate", response_model=UserResponse)
def deactivate_user(
    user_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin"])),
) -> User:
    target = user_repo.get(db, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if str(target.id) == str(current_user.id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Administrators cannot deactivate their own account.",
        )
    if not target.is_active:
        return target

    updated = user_repo.set_active(db, target, is_active=False)
    _audit(
        db,
        user=current_user,
        action="DEACTIVATE_USER",
        resource=f"User: {updated.email}",
        details=f"Deactivated user '{updated.username}'.",
        ip_address=_client_ip(request),
    )
    return updated
