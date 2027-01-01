"""Data access for the EnvVariable model (per-app/per-environment variables)."""
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.env_variable import EnvVariable
from app.repositories.base import BaseRepository


class EnvVariableRepository(BaseRepository[EnvVariable]):
    def get_scoped(
        self, db: Session, application_id: UUID | str, environment: str
    ) -> list[EnvVariable]:
        """All variables for one application within one environment, ordered by key."""
        return (
            db.query(EnvVariable)
            .filter(
                EnvVariable.application_id == application_id,
                EnvVariable.environment == environment,
            )
            .order_by(EnvVariable.env_key)
            .all()
        )

    def get_by_key(
        self,
        db: Session,
        application_id: UUID | str,
        environment: str,
        env_key: str,
    ) -> Optional[EnvVariable]:
        """Fetch a single variable by its unique (application, environment, key) scope."""
        return (
            db.query(EnvVariable)
            .filter(
                EnvVariable.application_id == application_id,
                EnvVariable.environment == environment,
                EnvVariable.env_key == env_key,
            )
            .first()
        )


env_variable_repo = EnvVariableRepository(EnvVariable)
