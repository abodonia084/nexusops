import uuid
from sqlalchemy import Column, String, ForeignKey, DateTime, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import Base

class BackupItem(Base):
    __tablename__ = "backups"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    application_id = Column(UUID(as_uuid=True), ForeignKey("applications.id", ondelete="CASCADE"), nullable=True)
    application_name = Column(String(150), nullable=True)
    database_name = Column(String(150), nullable=True)
    type = Column(String(30), nullable=False) # Application, Database
    size = Column(String(30), nullable=False, default="0 B")
    status = Column(String(30), nullable=False, default="In Progress") # Success, Failed, In Progress
    triggered_by = Column(String(255), nullable=False)
    server_id = Column(UUID(as_uuid=True), ForeignKey("servers.id", ondelete="SET NULL"), nullable=True)
    artifact_path = Column(String(500), nullable=True)
    offsite_uri = Column(String(500), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    # Relationships
    application = relationship("Application", backref="backups")
    server = relationship("Server", backref="backups")
