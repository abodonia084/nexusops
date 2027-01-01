"""Schemas for per-application/per-environment variables (Phase 4).

API uses camelCase (``key``/``value``) while the ORM stores ``env_key``/``env_value``.
Secret values are AES-256-GCM encrypted at rest and never returned by list endpoints.
"""
import re
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import CamelModel

VALID_ENVIRONMENTS = {"DEV", "SIT", "UAT", "PROD"}
KEY_PATTERN = re.compile(r"^[A-Z0-9_]+$")
MASKED_VALUE = "••••••••••••"


def _normalize_key(value: str) -> str:
    """Uppercase and collapse whitespace runs to single underscores."""
    return re.sub(r"\s+", "_", value.strip()).upper()


def _validate_environment(value: str) -> str:
    if value not in VALID_ENVIRONMENTS:
        raise ValueError(
            f"Invalid environment '{value}'. Allowed: {sorted(VALID_ENVIRONMENTS)}."
        )
    return value


def _validate_key(value: str) -> str:
    normalized = _normalize_key(value)
    if not KEY_PATTERN.match(normalized):
        raise ValueError(
            "key must match ^[A-Z0-9_]+$ (letters, digits, and underscores only)."
        )
    return normalized


class EnvVariableCreate(CamelModel):
    application_id: UUID
    environment: str = Field(..., max_length=20)
    key: str = Field(..., min_length=1, max_length=255)
    value: str = Field(..., min_length=1)
    type: str = Field(default="Normal", pattern="^(Normal|Secret)$")

    @field_validator("environment")
    @classmethod
    def check_environment(cls, v: str) -> str:
        return _validate_environment(v)

    @field_validator("key")
    @classmethod
    def check_key(cls, v: str) -> str:
        return _validate_key(v)


class EnvVariableUpdate(CamelModel):
    value: Optional[str] = Field(None, min_length=1)
    type: Optional[str] = Field(None, pattern="^(Normal|Secret)$")


class EnvVariableResponse(CamelModel):
    id: UUID
    application_id: UUID
    environment: str
    key: str
    value: str  # masked placeholder for Secret type; plaintext for Normal
    type: str
    is_encrypted: bool
    created_at: datetime

    @classmethod
    def from_orm_model(cls, var) -> "EnvVariableResponse":
        """Build a list/response view. Secret values are masked, never decrypted here."""
        is_secret = var.type == "Secret"
        return cls(
            id=var.id,
            application_id=var.application_id,
            environment=var.environment,
            key=var.env_key,
            value=MASKED_VALUE if is_secret else var.env_value,
            type=var.type,
            is_encrypted=is_secret,
            created_at=var.created_at,
        )


class EnvVariableRevealResponse(CamelModel):
    id: UUID
    key: str
    value: str


class EnvVariableListResponse(CamelModel):
    variables: list[EnvVariableResponse]
    total: int
