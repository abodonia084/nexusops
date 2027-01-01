from pydantic import Field, field_validator
from typing import Optional
from uuid import UUID
from datetime import datetime

from app.schemas.base import CamelModel

_VALID_CHANNELS = {"slack", "teams", "email"}
_VALID_METRICS = {"CPU", "RAM", "Disk", "Latency", "FailureRate"}


class AlertRuleCreate(CamelModel):
    name: str = Field(..., max_length=150)
    metric: str = Field(..., pattern="^(CPU|RAM|Disk|Latency|FailureRate)$")
    threshold: float = Field(..., ge=0)
    comparison: str = Field(..., pattern="^(greater_than|less_than)$")
    duration_minutes: int = Field(default=5, ge=1, le=60)
    channels: list[str] = Field(..., min_length=1)
    is_enabled: bool = True

    @field_validator("channels")
    @classmethod
    def validate_channels(cls, channels: list[str]) -> list[str]:
        normalized = [c.lower() for c in channels]
        invalid = [c for c in normalized if c not in _VALID_CHANNELS]
        if invalid:
            raise ValueError(f"Invalid channels: {invalid}. Allowed: slack, teams, email.")
        return normalized


class AlertRuleUpdate(CamelModel):
    name: Optional[str] = Field(None, max_length=150)
    metric: Optional[str] = Field(None, pattern="^(CPU|RAM|Disk|Latency|FailureRate)$")
    threshold: Optional[float] = Field(None, ge=0)
    comparison: Optional[str] = Field(None, pattern="^(greater_than|less_than)$")
    duration_minutes: Optional[int] = Field(None, ge=1, le=60)
    channels: Optional[list[str]] = None
    is_enabled: Optional[bool] = None

    @field_validator("channels")
    @classmethod
    def validate_channels(cls, channels: Optional[list[str]]) -> Optional[list[str]]:
        if channels is None:
            return None
        normalized = [c.lower() for c in channels]
        invalid = [c for c in normalized if c not in _VALID_CHANNELS]
        if invalid:
            raise ValueError(f"Invalid channels: {invalid}. Allowed: slack, teams, email.")
        return normalized


class AlertRuleResponse(CamelModel):
    id: UUID
    name: str
    metric: str
    threshold: float
    comparison: str
    duration_minutes: int
    channels: list[str]
    is_enabled: bool
    created_at: datetime


class AlertRuleListResponse(CamelModel):
    rules: list[AlertRuleResponse]
    total: int


class AlertIncidentResponse(CamelModel):
    id: UUID
    rule_id: Optional[UUID] = None
    rule_name: str
    severity: str
    resource: str
    message: str
    is_resolved: bool
    resolved_at: Optional[datetime] = None
    created_at: datetime


class AlertIncidentListResponse(CamelModel):
    incidents: list[AlertIncidentResponse]
    total: int


class NotificationChannelsResponse(CamelModel):
    slack: bool
    teams: bool
    email: bool
