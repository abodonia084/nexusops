"""Authentication primitives: password hashing, JWT issuance/validation,
and the `get_current_user` dependency used to protect routes.

bcrypt is used directly (rather than via passlib) for reliability on
Python 3.14, where passlib's legacy `crypt` backend is unavailable.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.config import settings
from app.core.database import get_db
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_STR}/auth/login",
    auto_error=False,
)

# bcrypt rejects passwords longer than 72 bytes.
_BCRYPT_MAX_BYTES = 72


def hash_password(password: str) -> str:
    pw = password.encode("utf-8")[:_BCRYPT_MAX_BYTES]
    return bcrypt.hashpw(pw, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        pw = plain_password.encode("utf-8")[:_BCRYPT_MAX_BYTES]
        return bcrypt.checkpw(pw, hashed_password.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def _encode(payload: dict, expires_delta: timedelta) -> str:
    to_encode = payload.copy()
    to_encode["exp"] = datetime.now(timezone.utc) + expires_delta
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_access_token(user: User) -> str:
    return _encode(
        {
            "sub": str(user.id),
            "username": user.username,
            "role": user.role,
            "type": "access",
            "tv": user.token_version or 0,
        },
        timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    )


def create_refresh_token(user: User) -> str:
    return _encode(
        {
            "sub": str(user.id),
            "type": "refresh",
            "tv": user.token_version or 0,
        },
        timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )


def _token_version_matches(payload: dict, user: User) -> bool:
    claim = payload.get("tv")
    if claim is None:
        return (user.token_version or 0) == 0
    return int(claim) == int(user.token_version or 0)


def get_current_user(
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    auth_token = token
    if auth_token is None and settings.USE_HTTPONLY_COOKIES:
        auth_token = request.cookies.get("nexusops_access_token")
    if not auth_token:
        raise credentials_exception

    try:
        payload = jwt.decode(
            auth_token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
        )
        if payload.get("type") != "access":
            raise credentials_exception
        user_id: Optional[str] = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id).first()
    if user is None or not user.is_active:
        raise credentials_exception
    if not _token_version_matches(payload, user):
        raise credentials_exception
    return user
