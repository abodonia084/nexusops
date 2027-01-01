from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.append(str(ROOT))

from app.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.user import User
from app.repositories.user_repo import user_repo


SEED_USERS = [
    {
        "username": "root.admin",
        "email": "admin@nexusops.internal",
        "role": "Admin",
    },
    {
        "username": "systems.devops",
        "email": "devops@nexusops.internal",
        "role": "DevOps",
    },
    {
        "username": "app.developer",
        "email": "developer@nexusops.internal",
        "role": "Developer",
    },
    {
        "username": "guest.viewer",
        "email": "viewer@nexusops.internal",
        "role": "Viewer",
    },
]
MIN_PASSWORD_LENGTH = 8  # same minimum as the login schema


def main() -> None:
    password = settings.SEED_USER_PASSWORD
    if not password:
        print("SEED_USER_PASSWORD is not set: demo users were not created or changed. Set it in backend/.env.")
        return
    if len(password) < MIN_PASSWORD_LENGTH:
        raise SystemExit(f"SEED_USER_PASSWORD must have at least {MIN_PASSWORD_LENGTH} characters.")

    db = SessionLocal()
    try:
        for item in SEED_USERS:
            user = user_repo.get_by_identifier(db, item["email"])
            if user is None:
                user = User(
                    username=item["username"],
                    email=item["email"],
                    role=item["role"],
                    hashed_password=hash_password(password),
                    is_active=True,
                )
                db.add(user)
                print(f"created {item['email']} ({item['role']})")
            else:
                user.username = item["username"]
                user.role = item["role"]
                user.hashed_password = hash_password(password)
                user.is_active = True
                print(f"updated {item['email']} ({item['role']})")

        db.commit()
    finally:
        db.close()


if __name__ == "__main__":
    main()
