from pydantic import Field
from typing import Optional
from uuid import UUID
from datetime import datetime

from app.schemas.base import CamelModel


class UserCreate(CamelModel):
    username: str = Field(..., min_length=3, max_length=100)
    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8)
    role: str = Field(default="Viewer", pattern="^(Admin|DevOps|Developer|Viewer)$")


class UserUpdate(CamelModel):
    username: Optional[str] = Field(None, min_length=3, max_length=100)
    email: Optional[str] = Field(None, max_length=255)
    role: Optional[str] = Field(None, pattern="^(Admin|DevOps|Developer|Viewer)$")
    is_active: Optional[bool] = None


class UserResponse(CamelModel):
    id: UUID
    username: str
    email: str
    role: str
    is_active: bool
    created_at: datetime
    updated_at: Optional[datetime] = None


class UserRoleUpdate(CamelModel):
    role: str = Field(..., pattern="^(Admin|DevOps|Developer|Viewer)$")


class UserPasswordReset(CamelModel):
    password: str = Field(..., min_length=8)


class UserListResponse(CamelModel):
    users: list[UserResponse]
    total: int
