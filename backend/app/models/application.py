import uuid
from sqlalchemy import Column, String, Text, DateTime, Integer, Table, ForeignKey, func
from sqlalchemy.dialects.postgresql import UUID, ARRAY, JSONB
from sqlalchemy.orm import relationship
from app.models.base import Base

# Many-to-Many association mapping table
app_server_map = Table(
    "app_server_map",
    Base.metadata,
    Column(
        "application_id",
        UUID(as_uuid=True),
        ForeignKey("applications.id", ondelete="CASCADE"),
        primary_key=True
    ),
    Column(
        "server_id",
        UUID(as_uuid=True),
        ForeignKey("servers.id", ondelete="CASCADE"),
        primary_key=True
    )
)

class Application(Base):
    __tablename__ = "applications"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(150), unique=True, nullable=False)
    description = Column(Text, nullable=True)
    repository_url = Column(String(255), nullable=False)
    application_type = Column(String(50), nullable=False)
    default_branch = Column(String(100), default="main")
    dockerfile_location = Column(String(255), default="./Dockerfile")
    build_command = Column(String(255), nullable=True)
    start_command = Column(String(255), nullable=True)
    health_check_url = Column(String(255), nullable=True)
    published_port = Column(Integer, nullable=True)
    container_port = Column(Integer, nullable=True)
    deploy_strategy = Column(String(50), nullable=False, default="local_build_artifact")
    compose_config = Column(JSONB, nullable=True)
    artifact_config = Column(JSONB, nullable=True)
    tags = Column(ARRAY(String(50)), nullable=True)
    environments = Column(ARRAY(String(20)), nullable=True) # Permitted staging environments
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Map relationship to Server
    servers = relationship(
        "Server",
        secondary=app_server_map,
        backref="applications"
    )
