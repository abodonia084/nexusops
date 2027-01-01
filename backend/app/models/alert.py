import uuid
from sqlalchemy import Column, String, Text, Float, Integer, Boolean, ForeignKey, DateTime, func
from sqlalchemy.dialects.postgresql import UUID, ARRAY
from sqlalchemy.orm import relationship
from app.models.base import Base

class AlertRule(Base):
    __tablename__ = "alert_rules"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(150), nullable=False)
    metric = Column(String(50), nullable=False) # CPU, RAM, Disk, Latency, FailureRate
    threshold = Column(Float, nullable=False)
    comparison = Column(String(30), nullable=False) # greater_than, less_than
    duration_minutes = Column(Integer, nullable=False, default=5)
    channels = Column(ARRAY(String(50)), nullable=False) # slack, email, teams
    is_enabled = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class AlertIncident(Base):
    __tablename__ = "alert_incidents"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    rule_id = Column(UUID(as_uuid=True), ForeignKey("alert_rules.id", ondelete="CASCADE"), nullable=True)
    rule_name = Column(String(150), nullable=False)
    severity = Column(String(20), nullable=False) # Warning, Critical
    resource = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    is_resolved = Column(Boolean, nullable=False, default=False, index=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    # Relationships
    rule = relationship("AlertRule", backref="incidents")


class AlertBreachState(Base):
    """Tracks when a metric breach started for duration_minutes enforcement."""

    __tablename__ = "alert_breach_states"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    rule_id = Column(UUID(as_uuid=True), ForeignKey("alert_rules.id", ondelete="CASCADE"), nullable=False)
    resource = Column(String(255), nullable=False)
    breach_started_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    rule = relationship("AlertRule", backref="breach_states")
