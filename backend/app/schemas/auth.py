from pydantic import BaseModel, Field
from typing import Optional

from app.schemas.base import CamelModel
from app.schemas.user import UserResponse


# --- Auth Schemas ---
class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, description="Username or email")
    password: str = Field(..., min_length=8)


class TokenResponse(CamelModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse
    csrf_token: Optional[str] = None


class RefreshRequest(CamelModel):
    refresh_token: str


class LogoutResponse(CamelModel):
    status: str = "ok"
    message: str = "Session terminated."


class TokenData(BaseModel):
    user_id: Optional[str] = None
    username: Optional[str] = None
    role: Optional[str] = None

