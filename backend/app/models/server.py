import uuid
from sqlalchemy import Column, String, Integer, Text, Float, DateTime, func
from sqlalchemy.dialects.postgresql import UUID, ARRAY
from app.models.base import Base

class Server(Base):
    __tablename__ = "servers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    hostname = Column(String(255), nullable=False)
    ip_address = Column(String(45), nullable=False)
    ssh_port = Column(Integer, nullable=False, default=22)
    ssh_username = Column(String(100), nullable=False, default="ops-admin")
    ssh_encrypted_key = Column(Text, nullable=False)
    ssh_host_key_fingerprint = Column(String(255), nullable=True)
    environment = Column(String(20), nullable=False, index=True)
    tags = Column(ARRAY(String(50)), nullable=True)
    status = Column(String(30), nullable=False, default="Healthy", index=True)
    
    # Telemetry metrics columns
    cpu_usage_pct = Column(Float, default=0.0)
    ram_usage_pct = Column(Float, default=0.0)
    disk_usage_pct = Column(Float, default=0.0)
    uptime = Column(String(100), default="Offline")
    docker_status = Column(String(30), default="Not Installed")

    created_at = Column(DateTime(timezone=True), server_default=func.now())
