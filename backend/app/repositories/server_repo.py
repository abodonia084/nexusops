from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application import app_server_map
from app.models.server import Server
from app.repositories.base import BaseRepository


class ServerRepository(BaseRepository[Server]):
    def __init__(self):
        super().__init__(Server)

    def get_by_ip(self, db: Session, ip_address: str) -> Optional[Server]:
        return db.query(Server).filter(Server.ip_address == ip_address).first()

    def get_by_hostname(self, db: Session, hostname: str) -> Optional[Server]:
        return db.query(Server).filter(Server.hostname == hostname).first()

    def mark_offline(self, db: Session, server: Server) -> Server:
        """Record that the host could not be reached. The last metrics are kept."""
        return self.update(db, server, {"status": "Offline", "uptime": "Offline"})

    def has_exclusive_apps(self, db: Session, server_id: UUID) -> bool:
        """Return True if any application is exclusively hosted on this server.

        An application is "exclusively hosted" when this is its only entry in
        app_server_map.  Decommissioning would leave that app with no target.
        """
        linked_app_ids = db.execute(
            select(app_server_map.c.application_id).where(
                app_server_map.c.server_id == server_id
            )
        ).scalars().all()

        for app_id in linked_app_ids:
            server_count = db.execute(
                select(app_server_map.c.server_id).where(
                    app_server_map.c.application_id == app_id
                )
            ).scalars().all()
            if len(server_count) == 1:
                return True
        return False


server_repo = ServerRepository()
