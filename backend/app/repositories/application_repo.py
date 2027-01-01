"""Data access for the Application model, including M:N server mapping helpers."""
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.application import Application
from app.models.server import Server
from app.repositories.base import BaseRepository


class ApplicationRepository(BaseRepository[Application]):
    def get_by_name(self, db: Session, name: str) -> Optional[Application]:
        """Fetch an application by its unique name."""
        return db.query(Application).filter(Application.name == name).first()

    def get_with_servers(self, db: Session, app_id: UUID | str) -> Optional[Application]:
        """Fetch an application with its servers eagerly loaded (avoids N+1)."""
        stmt = (
            select(Application)
            .where(Application.id == app_id)
            .options(joinedload(Application.servers))
        )
        return db.execute(stmt).unique().scalar_one_or_none()

    def set_servers(self, db: Session, app: Application, server_ids: list[UUID]) -> None:
        """Replace the application's server mappings.

        Validates that every supplied ID resolves to a real server before
        committing; raises ``ValueError`` listing any missing IDs otherwise.
        """
        unique_ids = list(dict.fromkeys(server_ids))
        servers = db.query(Server).filter(Server.id.in_(unique_ids)).all()

        if len(servers) != len(unique_ids):
            found = {s.id for s in servers}
            missing = [str(sid) for sid in unique_ids if sid not in found]
            raise ValueError(f"Server ID(s) not found: {missing}")

        app.servers = servers
        db.commit()
        db.refresh(app)


application_repo = ApplicationRepository(Application)
