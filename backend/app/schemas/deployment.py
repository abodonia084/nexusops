"""Schemas for deployments (Phase 5).

API uses camelCase (matching ``frontend/src/types.ts`` ``Deployment``) while the
ORM stores snake_case columns. ``applicationName``/``serverName`` are derived
from the related rows; ``timestamp`` maps to the ORM ``created_at`` column.
"""
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import CamelModel

VALID_ENVIRONMENTS = {"DEV", "SIT", "UAT", "PROD"}
# Phase 5 status machine. "Rolled Back" is retained for legacy/mock rows.
VALID_STATUSES = {"Pending", "Running", "Success", "Failed", "Rolled Back"}


class DeploymentTrigger(CamelModel):
    application_id: UUID
    server_id: UUID
    environment: str = Field(..., max_length=20)
    git_ref_type: str = Field(default="branch", pattern="^(branch|tag|commit)$")
    git_ref_value: str = Field(..., min_length=1, max_length=100)

    @field_validator("environment")
    @classmethod
    def check_environment(cls, v: str) -> str:
        if v not in VALID_ENVIRONMENTS:
            raise ValueError(
                f"Invalid environment '{v}'. Allowed: {sorted(VALID_ENVIRONMENTS)}."
            )
        return v


class DeploymentRollback(CamelModel):
    target_deployment_id: UUID


class DeploymentResponse(CamelModel):
    id: UUID
    application_id: UUID
    application_name: str
    server_id: UUID
    server_name: str
    environment: str
    status: str
    git_ref_type: str
    git_ref_value: str
    commit_hash: str
    commit_message: Optional[str] = None
    author: Optional[str] = None
    duration_ms: int
    deployed_by: str
    timestamp: datetime

    @classmethod
    def from_orm_model(cls, dep) -> "DeploymentResponse":
        """Build a response view, pulling display names from the related rows."""
        return cls(
            id=dep.id,
            application_id=dep.application_id,
            application_name=dep.application.name if dep.application else "—",
            server_id=dep.server_id,
            server_name=dep.server.name if dep.server else "—",
            environment=dep.environment,
            status=dep.status,
            git_ref_type=dep.git_ref_type,
            git_ref_value=dep.git_ref_value,
            commit_hash=dep.commit_hash,
            commit_message=dep.commit_message,
            author=dep.author,
            duration_ms=dep.duration_ms,
            deployed_by=dep.deployed_by,
            timestamp=dep.created_at,
        )


class DeploymentTriggerResponse(CamelModel):
    deployment_id: UUID
    status: str
    log_stream_url: str


class DeploymentLogsResponse(CamelModel):
    deployment_id: UUID
    lines: list[str]
    status: str
    finished: bool


class DeploymentListResponse(CamelModel):
    deployments: list[DeploymentResponse]
    total: int
