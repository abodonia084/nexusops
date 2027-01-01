import uuid

from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.models.base import Base


class ServerMetricsHistory(Base):
    __tablename__ = "server_metrics_history"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    server_id = Column(UUID(as_uuid=True), ForeignKey("servers.id", ondelete="CASCADE"), nullable=False)
    cpu_usage_pct = Column(Float, nullable=False)
    ram_usage_pct = Column(Float, nullable=False)
    disk_usage_pct = Column(Float, nullable=False)
    latency_ms = Column(Integer, nullable=False, default=0)
    failure_rate_pct = Column(Float, nullable=False, default=0.0)
    collected_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)

    server = relationship("Server", backref="metrics_history")
