"""Role-Based Access Control dependency.

Usage in a router:
    router.post("/servers", dependencies=[Depends(RoleChecker(["Admin", "DevOps"]))])
or to also receive the user:
    def handler(user: User = Depends(RoleChecker(["Admin"]))): ...
"""
from typing import Sequence

from fastapi import Depends, HTTPException, status

from app.core.security import get_current_user
from app.models.user import User


class RoleChecker:
    def __init__(self, allowed_roles: Sequence[str]):
        self.allowed_roles = list(allowed_roles)

    def __call__(self, current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Permission Denied: this action requires one of the "
                    f"following roles: {self.allowed_roles}."
                ),
            )
        return current_user
