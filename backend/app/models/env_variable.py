import uuid
from sqlalchemy import Column, String, Text, ForeignKey, DateTime, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import Base

class EnvVariable(Base):
    __tablename__ = "env_variables"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    application_id = Column(UUID(as_uuid=True), ForeignKey("applications.id", ondelete="CASCADE"), nullable=False, index=True)
    environment = Column(String(20), nullable=False)
    env_key = Column(String(255), nullable=False)
    env_value = Column(Text, nullable=False) # AES encrypted at rest if type = Secret
    type = Column(String(30), nullable=False, default="Normal") # Normal, Secret
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Constraints
    __table_args__ = (
        UniqueConstraint("application_id", "environment", "env_key", name="uq_app_env_key"),
    )

    # Relationships
    application = relationship("Application", backref="env_variables")
