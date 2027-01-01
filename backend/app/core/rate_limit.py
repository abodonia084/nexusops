"""Rate limiting helpers (Phase 10 + Remediation Phase 2).

Authenticated requests use a composite key ``{user_id}:{ip}`` so each
user behind a NAT gets a separate bucket. Public routes (login, health probes)
stay IP-only; login explicitly overrides with ``get_remote_address``.
"""
from __future__ import annotations

from typing import Optional

from fastapi import Request
from jose import JWTError, jwt
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.config import settings

# Paths that must never incorporate a user id into the rate-limit key.
_IP_ONLY_PATH_SUFFIXES = (
    "/auth/login",
    "/health",
    "/ready",
)


def get_client_ip(request: Request) -> str:
    if settings.TRUST_PROXY_HEADERS:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return get_remote_address(request)


def _extract_user_id(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization", "")
    token: Optional[str] = None
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
    elif settings.USE_HTTPONLY_COOKIES:
        token = request.cookies.get("nexusops_access_token")

    if not token:
        return None

    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None

    if payload.get("type") != "access":
        return None
    sub = payload.get("sub")
    return str(sub) if sub else None


def get_rate_limit_key(request: Request) -> str:
    """Composite user+IP for authenticated traffic; IP-only for public probes."""
    ip = get_client_ip(request)
    path = request.url.path

    for suffix in _IP_ONLY_PATH_SUFFIXES:
        if path.endswith(suffix):
            return ip

    user_id = _extract_user_id(request)
    if user_id:
        return f"{user_id}:{ip}"
    return ip


limiter = Limiter(
    key_func=get_rate_limit_key,
    enabled=settings.RATE_LIMIT_ENABLED,
    default_limits=[settings.AUTHENTICATED_RATE_LIMIT],
)
