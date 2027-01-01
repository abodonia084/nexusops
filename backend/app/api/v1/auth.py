from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.config import settings
from app.core.csrf import clear_csrf_cookie, generate_csrf_token, set_csrf_cookie
from app.core.database import get_db
from app.core.rate_limit import limiter
from slowapi.util import get_remote_address
from app.core.rbac import RoleChecker
from app.core.security import (
    _token_version_matches,
    create_access_token,
    create_refresh_token,
    get_current_user,
    verify_password,
)
from app.models.user import User
from app.repositories.user_repo import user_repo
from app.schemas.auth import LoginRequest, LogoutResponse, RefreshRequest, TokenResponse
from app.schemas.user import UserResponse

router = APIRouter(prefix="/auth", tags=["Auth"])


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    if not settings.USE_HTTPONLY_COOKIES:
        return
    secure = settings.ENVIRONMENT.lower() == "production"
    response.set_cookie(
        key="nexusops_access_token",
        value=access_token,
        httponly=True,
        secure=secure,
        samesite="strict" if secure else "lax",
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )
    response.set_cookie(
        key="nexusops_refresh_token",
        value=refresh_token,
        httponly=True,
        secure=secure,
        samesite="strict" if secure else "lax",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )


def _clear_auth_cookies(response: Response) -> None:
    if not settings.USE_HTTPONLY_COOKIES:
        return
    response.delete_cookie("nexusops_access_token")
    response.delete_cookie("nexusops_refresh_token")


def _issue_csrf(response: Response) -> str:
    token = generate_csrf_token()
    if settings.USE_HTTPONLY_COOKIES:
        set_csrf_cookie(response, token)
    return token


@router.post("/login", response_model=TokenResponse)
@limiter.limit(settings.LOGIN_RATE_LIMIT, key_func=get_remote_address)
def login(
    request: Request,
    credentials: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    user = user_repo.get_by_identifier(db, credentials.username)
    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is disabled.",
        )

    user_repo.write_auth_audit(
        db,
        user=user,
        action="LOGIN_SUCCESS",
        details="User established an authenticated API session.",
        ip_address=request.client.host if request.client else "unknown",
    )

    access_token = create_access_token(user)
    refresh_token = create_refresh_token(user)
    csrf_token = _issue_csrf(response)
    _set_auth_cookies(response, access_token, refresh_token)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token if settings.USE_HTTPONLY_COOKIES else None,
        user=user,
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh_session(
    payload: RefreshRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired refresh token.",
    )
    try:
        token_payload = jwt.decode(
            payload.refresh_token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
        )
        if token_payload.get("type") != "refresh":
            raise credentials_exception
        user_id = token_payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id).first()
    if user is None or not user.is_active:
        raise credentials_exception
    if not _token_version_matches(token_payload, user):
        raise credentials_exception

    access_token = create_access_token(user)
    refresh_token = create_refresh_token(user)
    csrf_token = _issue_csrf(response)
    _set_auth_cookies(response, access_token, refresh_token)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token if settings.USE_HTTPONLY_COOKIES else None,
        user=user,
    )


@router.post("/logout", response_model=LogoutResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LogoutResponse:
    user_repo.write_auth_audit(
        db,
        user=current_user,
        action="LOGOUT",
        details="Secure session terminated by client request.",
        ip_address=request.client.host if request.client else "unknown",
    )
    _clear_auth_cookies(response)
    clear_csrf_cookie(response)
    return LogoutResponse()


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.get("/admin-check")
def admin_check(current_user: User = Depends(RoleChecker(["Admin"]))) -> dict[str, str]:
    return {
        "status": "ok",
        "message": "Admin role accepted.",
        "role": current_user.role,
    }
