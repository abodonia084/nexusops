"""Double-submit CSRF protection for HttpOnly cookie auth (Remediation Phase 1).

When ``USE_HTTPONLY_COOKIES`` is enabled, mutating API requests must include an
``X-CSRF-Token`` header that matches the non-HttpOnly ``nexusops_csrf_token``
cookie set at login/refresh.
"""
import secrets

from fastapi import HTTPException, Request, Response, status
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings

CSRF_COOKIE_NAME = "nexusops_csrf_token"
CSRF_HEADER_NAME = "X-CSRF-Token"

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
CSRF_EXEMPT_PATHS = frozenset(
    {
        "/",
        f"{settings.API_V1_STR}/health",
        f"{settings.API_V1_STR}/ready",
        f"{settings.API_V1_STR}/openapi.json",
        "/docs",
        "/redoc",
    }
)


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def set_csrf_cookie(response: Response, token: str) -> None:
    secure = settings.ENVIRONMENT.lower() == "production"
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=token,
        httponly=False,
        secure=secure,
        samesite="strict" if secure else "lax",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )


def clear_csrf_cookie(response: Response) -> None:
    response.delete_cookie(CSRF_COOKIE_NAME)


def validate_csrf(request: Request) -> None:
    """Raise 403 when cookie auth is enabled and CSRF tokens do not match."""
    if not settings.USE_HTTPONLY_COOKIES:
        return
    if request.method in SAFE_METHODS:
        return
    if request.url.path in CSRF_EXEMPT_PATHS:
        return
    if request.url.path.endswith("/auth/login"):
        return

    cookie_token = request.cookies.get(CSRF_COOKIE_NAME)
    header_token = request.headers.get(CSRF_HEADER_NAME)
    if not cookie_token or not header_token or cookie_token != header_token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed. Refresh the session and retry.",
        )


class CSRFMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        validate_csrf(request)
        return await call_next(request)
