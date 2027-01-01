"""Data access for the Deployment model (Phase 5).

Eager-loads the related application and server so response serialization can
expose ``applicationName`` / ``serverName`` without an N+1 query.
"""
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session, joinedload

from app.models.deployment import Deployment
from app.repositories.base import BaseRepository


class DeploymentRepository(BaseRepository[Deployment]):
    def _base_query(self, db: Session):
        return db.query(Deployment).options(
            joinedload(Deployment.application),
            joinedload(Deployment.server),
        )

    def get_with_relations(self, db: Session, deployment_id: UUID | str) -> Optional[Deployment]:
        """Fetch one deployment with its application + server eagerly loaded."""
        return self._base_query(db).filter(Deployment.id == deployment_id).first()

    def list_for_app(self, db: Session, application_id: UUID | str) -> list[Deployment]:
        """Deployment history for one application, newest first."""
        return (
            self._base_query(db)
            .filter(Deployment.application_id == application_id)
            .order_by(Deployment.created_at.desc())
            .all()
        )

    def get_history(self, db: Session, limit: int = 200) -> list[Deployment]:
        """Full deployment history across all applications, newest first."""
        return (
            self._base_query(db)
            .order_by(Deployment.created_at.desc())
            .limit(limit)
            .all()
        )

    def get_last_success(
        self, db: Session, application_id: UUID | str, environment: str
    ) -> Optional[Deployment]:
        """Most recent ``Success`` deployment for an app+environment.

        Phase 8 rollback reuses this to find a valid revert target.
        """
        return (
            self._base_query(db)
            .filter(
                Deployment.application_id == application_id,
                Deployment.environment == environment,
                Deployment.status == "Success",
            )
            .order_by(Deployment.created_at.desc())
            .first()
        )


deployment_repo = DeploymentRepository(Deployment)
