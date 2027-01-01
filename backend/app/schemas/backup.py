from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import CamelModel


class BackupTrigger(CamelModel):
    application_id: UUID
    server_id: Optional[UUID] = None
    type: str = Field(..., pattern="^(Application|Database)$")
    database_name: Optional[str] = Field(None, min_length=1, max_length=150)

    @field_validator("database_name")
    @classmethod
    def normalize_database_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return v.strip()


class BackupUpdate(CamelModel):
    size: Optional[str] = Field(None, max_length=30)
    status: Optional[str] = Field(None, pattern="^(Success|Failed|In Progress)$")


class BackupResponse(CamelModel):
    id: UUID
    application_id: Optional[UUID] = None
    application_name: Optional[str] = None
    database_name: Optional[str] = None
    server_id: Optional[UUID] = None
    artifact_path: Optional[str] = None
    offsite_uri: Optional[str] = None
    expires_at: Optional[datetime] = None
    type: str
    size: str
    status: str
    triggered_by: str
    created_at: datetime


class BackupListResponse(CamelModel):
    backups: list[BackupResponse]
    total: int


class BackupRestoreResponse(CamelModel):
    backup_id: UUID
    status: str
