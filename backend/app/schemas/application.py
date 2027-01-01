from datetime import datetime
from typing import Any, Optional
from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import CamelModel

VALID_ENVIRONMENTS = {"DEV", "SIT", "UAT", "PROD"}
VALID_DEPLOY_STRATEGIES = {"local_build_artifact", "remote_git_build", "docker_compose"}


def _validate_health_check_url(value: Optional[str]) -> Optional[str]:
    if value is not None and value != "" and not value.startswith("/"):
        raise ValueError("health_check_url must start with '/'")
    return value


def _validate_environments(values: Optional[list[str]]) -> Optional[list[str]]:
    if values is None:
        return values
    invalid = set(values) - VALID_ENVIRONMENTS
    if invalid:
        raise ValueError(
            f"Invalid environment(s): {sorted(invalid)}. "
            f"Allowed: {sorted(VALID_ENVIRONMENTS)}."
        )
    return values


class ApplicationCreate(CamelModel):
    name: str = Field(..., min_length=1, max_length=150)
    description: Optional[str] = None
    repository_url: str = Field(..., min_length=1, max_length=255)
    application_type: str = Field(..., min_length=1, max_length=50)
    default_branch: str = Field(default="main", max_length=100)
    dockerfile_location: str = Field(default="./Dockerfile", max_length=255)
    build_command: Optional[str] = Field(None, max_length=255)
    start_command: Optional[str] = Field(None, max_length=255)
    health_check_url: Optional[str] = Field(None, max_length=255)
    published_port: Optional[int] = Field(None, ge=1, le=65535)
    container_port: Optional[int] = Field(None, ge=1, le=65535)
    deploy_strategy: str = Field(default="local_build_artifact", max_length=50)
    compose_config: Optional[dict[str, Any]] = None
    artifact_config: Optional[dict[str, Any]] = None
    tags: Optional[list[str]] = None
    environments: list[str] = Field(..., min_length=1)
    server_ids: list[UUID] = Field(..., min_length=1, description="Server UUIDs to associate")

    @field_validator("health_check_url")
    @classmethod
    def check_health_check_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_health_check_url(v)

    @field_validator("environments")
    @classmethod
    def check_environments(cls, v: list[str]) -> list[str]:
        return _validate_environments(v)

    @field_validator("deploy_strategy")
    @classmethod
    def check_deploy_strategy(cls, v: str) -> str:
        if v not in VALID_DEPLOY_STRATEGIES:
            raise ValueError(
                f"Invalid deploy_strategy '{v}'. Allowed: {sorted(VALID_DEPLOY_STRATEGIES)}."
            )
        return v


class ApplicationUpdate(CamelModel):
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    description: Optional[str] = None
    repository_url: Optional[str] = Field(None, min_length=1, max_length=255)
    application_type: Optional[str] = Field(None, min_length=1, max_length=50)
    default_branch: Optional[str] = Field(None, max_length=100)
    dockerfile_location: Optional[str] = Field(None, max_length=255)
    build_command: Optional[str] = Field(None, max_length=255)
    start_command: Optional[str] = Field(None, max_length=255)
    health_check_url: Optional[str] = Field(None, max_length=255)
    published_port: Optional[int] = Field(None, ge=1, le=65535)
    container_port: Optional[int] = Field(None, ge=1, le=65535)
    deploy_strategy: Optional[str] = Field(None, max_length=50)
    compose_config: Optional[dict[str, Any]] = None
    artifact_config: Optional[dict[str, Any]] = None
    tags: Optional[list[str]] = None
    environments: Optional[list[str]] = None
    server_ids: Optional[list[UUID]] = None

    @field_validator("health_check_url")
    @classmethod
    def check_health_check_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_health_check_url(v)

    @field_validator("environments")
    @classmethod
    def check_environments(cls, v: Optional[list[str]]) -> Optional[list[str]]:
        return _validate_environments(v)

    @field_validator("deploy_strategy")
    @classmethod
    def check_deploy_strategy(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        if v not in VALID_DEPLOY_STRATEGIES:
            raise ValueError(
                f"Invalid deploy_strategy '{v}'. Allowed: {sorted(VALID_DEPLOY_STRATEGIES)}."
            )
        return v


class ApplicationResponse(CamelModel):
    id: UUID
    name: str
    description: Optional[str] = None
    repository_url: str
    application_type: str
    default_branch: str
    dockerfile_location: Optional[str] = None
    build_command: Optional[str] = None
    start_command: Optional[str] = None
    health_check_url: Optional[str] = None
    published_port: Optional[int] = None
    container_port: Optional[int] = None
    deploy_strategy: str = "local_build_artifact"
    compose_config: Optional[dict[str, Any]] = None
    artifact_config: Optional[dict[str, Any]] = None
    tags: list[str] = []
    environments: list[str] = []
    server_ids: list[UUID] = []
    created_at: datetime

    @classmethod
    def from_orm_model(cls, app) -> "ApplicationResponse":
        return cls(
            id=app.id,
            name=app.name,
            description=app.description,
            repository_url=app.repository_url,
            application_type=app.application_type,
            default_branch=app.default_branch,
            dockerfile_location=app.dockerfile_location,
            build_command=app.build_command,
            start_command=app.start_command,
            health_check_url=app.health_check_url,
            published_port=app.published_port,
            container_port=app.container_port,
            deploy_strategy=app.deploy_strategy or "local_build_artifact",
            compose_config=app.compose_config,
            artifact_config=app.artifact_config,
            tags=app.tags or [],
            environments=app.environments or [],
            server_ids=[s.id for s in app.servers] if app.servers else [],
            created_at=app.created_at,
        )


class ApplicationListResponse(CamelModel):
    applications: list[ApplicationResponse]
    total: int
