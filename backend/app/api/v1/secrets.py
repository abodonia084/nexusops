from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.audit import AuditLog
from app.models.env_variable import EnvVariable
from app.models.user import User
from app.repositories.application_repo import application_repo
from app.repositories.env_variable_repo import env_variable_repo
from app.schemas.env_variable import (
    EnvVariableCreate,
    EnvVariableListResponse,
    EnvVariableResponse,
    EnvVariableRevealResponse,
    EnvVariableUpdate,
)
from app.services.secrets_service import decrypt, encrypt

router = APIRouter(prefix="/secrets", tags=["Secrets & Variables"])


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


def _plaintext(var: EnvVariable) -> str:
    """Return the decrypted plaintext for a stored variable."""
    return decrypt(var.env_value) if var.type == "Secret" else var.env_value


@router.get("", response_model=EnvVariableListResponse)
def list_secrets(
    application_id: UUID = Query(..., alias="applicationId"),
    environment: str = Query(...),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),  # all authenticated roles; values masked
) -> EnvVariableListResponse:
    variables = env_variable_repo.get_scoped(db, application_id, environment)
    return EnvVariableListResponse(
        variables=[EnvVariableResponse.from_orm_model(v) for v in variables],
        total=len(variables),
    )


@router.post("", response_model=EnvVariableResponse, status_code=status.HTTP_201_CREATED)
def create_secret(
    payload: EnvVariableCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps", "Developer"])),
) -> EnvVariableResponse:
    if not application_repo.get(db, payload.application_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Application not found."
        )

    if env_variable_repo.get_by_key(
        db, payload.application_id, payload.environment, payload.key
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"A variable named '{payload.key}' already exists for the "
                f"{payload.environment} environment."
            ),
        )

    is_secret = payload.type == "Secret"
    var = EnvVariable(
        application_id=payload.application_id,
        environment=payload.environment,
        env_key=payload.key,
        env_value=encrypt(payload.value) if is_secret else payload.value,
        type=payload.type,
    )
    db.add(var)
    db.commit()
    db.refresh(var)

    _audit(
        db,
        user=current_user,
        action="CREATE_ENVIRONMENT_SECRET",
        resource=f"App: {payload.application_id} / Key: {var.env_key}",
        details=(
            f"Declared {var.type} variable '{var.env_key}' for {var.environment}."
            + (" Value AES-256-GCM encrypted at rest." if is_secret else "")
        ),
        ip_address=_client_ip(request),
    )
    return EnvVariableResponse.from_orm_model(var)


@router.get("/{variable_id}/reveal", response_model=EnvVariableRevealResponse)
def reveal_secret(
    variable_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),  # Developer/Viewer 403 (§10.3)
) -> EnvVariableRevealResponse:
    var = env_variable_repo.get(db, variable_id)
    if not var:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Variable not found."
        )

    _audit(
        db,
        user=current_user,
        action="VIEW_ENVIRONMENT_SECRET",
        resource=f"App: {var.application_id} / Key: {var.env_key}",
        details=f"Revealed decrypted value of '{var.env_key}' in {var.environment}.",
        ip_address=_client_ip(request),
    )
    return EnvVariableRevealResponse(id=var.id, key=var.env_key, value=_plaintext(var))


@router.put("/{variable_id}", response_model=EnvVariableResponse)
def update_secret(
    variable_id: UUID,
    payload: EnvVariableUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps", "Developer"])),
) -> EnvVariableResponse:
    var = env_variable_repo.get(db, variable_id)
    if not var:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Variable not found."
        )

    new_type = payload.type if payload.type is not None else var.type
    value_changed = payload.value is not None
    type_changed = payload.type is not None and payload.type != var.type

    # Re-derive the stored representation whenever the value or the encryption
    # mode changes, so the at-rest form always matches the (possibly new) type.
    if value_changed or type_changed:
        plaintext = payload.value if value_changed else _plaintext(var)
        var.env_value = encrypt(plaintext) if new_type == "Secret" else plaintext

    var.type = new_type
    db.add(var)
    db.commit()
    db.refresh(var)

    _audit(
        db,
        user=current_user,
        action="UPDATE_ENVIRONMENT_SECRET",
        resource=f"App: {var.application_id} / Key: {var.env_key}",
        details=(
            f"Updated variable '{var.env_key}' in {var.environment}. Fields changed: "
            f"{', '.join(sorted(payload.model_dump(exclude_unset=True).keys())) or 'none'}."
        ),
        ip_address=_client_ip(request),
    )
    return EnvVariableResponse.from_orm_model(var)


@router.delete("/{variable_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_secret(
    variable_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps", "Developer"])),
) -> None:
    var = env_variable_repo.get(db, variable_id)
    if not var:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Variable not found."
        )

    key, environment, app_id = var.env_key, var.environment, var.application_id
    env_variable_repo.delete(db, var)

    _audit(
        db,
        user=current_user,
        action="DELETE_ENVIRONMENT_SECRET",
        resource=f"App: {app_id} / Key: {key}",
        details=f"Deleted variable '{key}' from {environment}.",
        ip_address=_client_ip(request),
    )
