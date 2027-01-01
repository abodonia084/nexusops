from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.user import User
from app.repositories.base import BaseRepository


class UserRepository(BaseRepository[User]):
    def __init__(self):
        super().__init__(User)

    def get_by_identifier(self, db: Session, identifier: str) -> Optional[User]:
        """Look up a user by email or username (case-insensitive)."""
        ident = identifier.strip().lower()
        return (
            db.query(User)
            .filter(
                (func.lower(User.email) == ident)
                | (func.lower(User.username) == ident)
            )
            .first()
        )

    def list_all(self, db: Session) -> list[User]:
        return db.query(User).order_by(User.username.asc()).all()

    def update_role(self, db: Session, user: User, role: str) -> User:
        user.role = role
        user.token_version = (user.token_version or 0) + 1
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    def create_user(
        self,
        db: Session,
        *,
        username: str,
        email: str,
        hashed_password: str,
        role: str,
    ) -> User:
        user = User(
            username=username.strip(),
            email=email.strip().lower(),
            hashed_password=hashed_password,
            role=role,
            is_active=True,
            token_version=0,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    def get_by_email(self, db: Session, email: str) -> Optional[User]:
        return db.query(User).filter(func.lower(User.email) == email.strip().lower()).first()

    def get_by_username(self, db: Session, username: str) -> Optional[User]:
        return db.query(User).filter(func.lower(User.username) == username.strip().lower()).first()

    def set_active(self, db: Session, user: User, *, is_active: bool) -> User:
        user.is_active = is_active
        user.token_version = (user.token_version or 0) + 1
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    def update_password(self, db: Session, user: User, hashed_password: str) -> User:
        user.hashed_password = hashed_password
        user.token_version = (user.token_version or 0) + 1
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    def write_auth_audit(
        self,
        db: Session,
        *,
        user: User,
        action: str,
        details: str,
        ip_address: str,
    ) -> AuditLog:
        audit_log = AuditLog(
            user_id=str(user.id),
            username=user.email,
            role=user.role,
            action=action,
            resource="auth",
            details=details,
            ip_address=ip_address,
        )
        db.add(audit_log)
        db.commit()
        db.refresh(audit_log)
        return audit_log


user_repo = UserRepository()
