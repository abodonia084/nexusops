from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.application import Application
from app.models.audit import AuditLog
from app.models.user import User
from app.repositories.application_repo import application_repo
from app.schemas.application import (
    ApplicationCreate,
    ApplicationListResponse,
    ApplicationResponse,
    ApplicationUpdate,
)

router = APIRouter(prefix="/applications", tags=["Applications"])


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


@router.get("", response_model=ApplicationListResponse)
def list_applications(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),  # all authenticated roles
) -> ApplicationListResponse:
    apps = application_repo.list(db, limit=500)
    return ApplicationListResponse(
        applications=[ApplicationResponse.from_orm_model(a) for a in apps],
        total=len(apps),
    )


@router.post("", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
def create_application(
    payload: ApplicationCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps", "Developer"])),
) -> ApplicationResponse:
    if application_repo.get_by_name(db, payload.name):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"An application named '{payload.name}' already exists.",
        )

    if not payload.environments:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one environment is required.",
        )
    if not payload.server_ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one server is required.",
        )

    app = Application(
        name=payload.name,
        description=payload.description,
        repository_url=payload.repository_url,
        application_type=payload.application_type,
        default_branch=payload.default_branch,
        dockerfile_location=payload.dockerfile_location,
        build_command=payload.build_command,
        start_command=payload.start_command,
        health_check_url=payload.health_check_url,
        published_port=payload.published_port,
        container_port=payload.container_port,
        deploy_strategy=payload.deploy_strategy,
        compose_config=payload.compose_config,
        artifact_config=payload.artifact_config,
        tags=payload.tags or [],
        environments=payload.environments,
    )
    db.add(app)
    db.flush()  # assign PK without committing; rolls back if server validation fails

    try:
        application_repo.set_servers(db, app, payload.server_ids)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )

    _audit(
        db,
        user=current_user,
        action="CREATE_APPLICATION",
        resource=f"Application: {app.name}",
        details=(
            f"Registered {app.application_type} application from {app.repository_url} "
            f"across {len(app.environments or [])} environment(s) on "
            f"{len(payload.server_ids)} server(s)."
        ),
        ip_address=_client_ip(request),
    )
    return ApplicationResponse.from_orm_model(app)


@router.put("/{application_id}", response_model=ApplicationResponse)
def update_application(
    application_id: UUID,
    payload: ApplicationUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps", "Developer"])),
) -> ApplicationResponse:
    app = application_repo.get(db, application_id)
    if not app:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Application not found."
        )

    if payload.name is not None and payload.name != app.name:
        existing = application_repo.get_by_name(db, payload.name)
        if existing and str(existing.id) != str(application_id):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"An application named '{payload.name}' already exists.",
            )

    if payload.environments is not None and len(payload.environments) == 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one environment is required.",
        )

    if payload.server_ids is not None:
        if len(payload.server_ids) == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="At least one server is required.",
            )
        try:
            application_repo.set_servers(db, app, payload.server_ids)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            )

    updates = payload.model_dump(exclude_unset=True, exclude={"server_ids"})
    if updates:
        application_repo.update(db, app, updates)
    else:
        db.refresh(app)

    _audit(
        db,
        user=current_user,
        action="UPDATE_APPLICATION",
        resource=f"Application: {app.name}",
        details=(
            "Updated application configuration. Fields changed: "
            f"{', '.join(sorted(set(payload.model_dump(exclude_unset=True).keys()))) or 'none'}."
        ),
        ip_address=_client_ip(request),
    )
    return ApplicationResponse.from_orm_model(app)


@router.delete("/{application_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application(
    application_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),  # Developers cannot delete (§10.3)
) -> None:
    app = application_repo.get(db, application_id)
    if not app:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Application not found."
        )

    app_name = app.name
    application_repo.delete(db, app)

    _audit(
        db,
        user=current_user,
        action="DELETE_APPLICATION",
        resource=f"Application: {app_name}",
        details=f"Decommissioned application '{app_name}' and its server mappings.",
        ip_address=_client_ip(request),
    )
