import uuid
from sqlalchemy import Column, String, Integer, Text, ForeignKey, DateTime, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import Base

class Deployment(Base):
    __tablename__ = "deployments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    application_id = Column(UUID(as_uuid=True), ForeignKey("applications.id", ondelete="CASCADE"), nullable=False, index=True)
    server_id = Column(UUID(as_uuid=True), ForeignKey("servers.id", ondelete="RESTRICT"), nullable=False)
    environment = Column(String(20), nullable=False)
    status = Column(String(30), nullable=False, default="Pending", index=True)
    git_ref_type = Column(String(20), nullable=False) # branch, tag, commit
    git_ref_value = Column(String(100), nullable=False)
    commit_hash = Column(String(40), nullable=False)
    commit_message = Column(Text, nullable=True)
    author = Column(String(150), nullable=True)
    duration_ms = Column(Integer, nullable=False, default=0)
    deployed_by = Column(String(255), nullable=False)
    log_text = Column(Text, nullable=False, default="", server_default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    # Relationships
    application = relationship("Application", backref="deployments")
    server = relationship("Server", backref="deployments")
