"""Data access for AlertRule and AlertIncident models."""
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.alert import AlertIncident, AlertRule
from app.repositories.base import BaseRepository


class AlertRuleRepository(BaseRepository[AlertRule]):
    def list_all(self, db: Session) -> list[AlertRule]:
        return db.query(AlertRule).order_by(AlertRule.created_at.desc()).all()

    def list_enabled(self, db: Session) -> list[AlertRule]:
        return (
            db.query(AlertRule)
            .filter(AlertRule.is_enabled.is_(True))
            .order_by(AlertRule.created_at.desc())
            .all()
        )

    def get_by_name(self, db: Session, name: str) -> Optional[AlertRule]:
        return db.query(AlertRule).filter(AlertRule.name == name).first()


class AlertIncidentRepository(BaseRepository[AlertIncident]):
    def list_incidents(
        self,
        db: Session,
        *,
        resolved: bool | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> list[AlertIncident]:
        q = db.query(AlertIncident)
        if resolved is not None:
            q = q.filter(AlertIncident.is_resolved.is_(resolved))
        return (
            q.order_by(AlertIncident.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    def count_open(self, db: Session) -> int:
        return (
            db.query(AlertIncident)
            .filter(AlertIncident.is_resolved.is_(False))
            .count()
        )

    def get_open_for_rule(
        self, db: Session, rule_id: UUID, resource: str
    ) -> Optional[AlertIncident]:
        return (
            db.query(AlertIncident)
            .filter(
                AlertIncident.rule_id == rule_id,
                AlertIncident.resource == resource,
                AlertIncident.is_resolved.is_(False),
            )
            .first()
        )


alert_rule_repo = AlertRuleRepository(AlertRule)
alert_incident_repo = AlertIncidentRepository(AlertIncident)
