from pydantic import Field
from typing import Optional
from uuid import UUID
from datetime import datetime

from app.schemas.base import CamelModel


class ServerMetrics(CamelModel):
    cpu: float = 0.0
    ram: float = 0.0
    disk: float = 0.0
    uptime: str = "Offline"
    docker_status: str = "Not Installed"


class ServerCreate(CamelModel):
    name: str = Field(..., max_length=150)
    description: Optional[str] = None
    hostname: str = Field(..., max_length=255)
    ip_address: str = Field(..., max_length=45)
    ssh_port: int = Field(default=22, ge=1, le=65535)
    ssh_username: str = Field(default="ops-admin", max_length=100)
    ssh_private_key: str = Field(..., description="Raw SSH private key (encrypted at rest)")
    environment: str = Field(..., pattern=r"^(DEV|SIT|UAT|PROD)$")
    tags: Optional[list[str]] = None


class ServerUpdate(CamelModel):
    name: Optional[str] = Field(None, max_length=150)
    description: Optional[str] = None
    hostname: Optional[str] = Field(None, max_length=255)
    ip_address: Optional[str] = Field(None, max_length=45)
    ssh_port: Optional[int] = Field(None, ge=1, le=65535)
    ssh_username: Optional[str] = Field(None, max_length=100)
    ssh_private_key: Optional[str] = None
    environment: Optional[str] = Field(None, pattern=r"^(DEV|SIT|UAT|PROD)$")
    tags: Optional[list[str]] = None
    status: Optional[str] = Field(None, pattern=r"^(Healthy|Warning|Critical|Offline)$")


class ServerResponse(CamelModel):
    id: UUID
    name: str
    description: Optional[str] = None
    hostname: str
    ip_address: str
    ssh_port: int
    ssh_username: str
    environment: str
    tags: Optional[list[str]] = None
    status: str
    metrics: ServerMetrics
    created_at: datetime

    @classmethod
    def from_orm_model(cls, server) -> "ServerResponse":
        """Map flat ORM columns into nested metrics shape expected by the frontend."""
        return cls(
            id=server.id,
            name=server.name,
            description=server.description,
            hostname=server.hostname,
            ip_address=server.ip_address,
            ssh_port=server.ssh_port,
            ssh_username=server.ssh_username,
            environment=server.environment,
            tags=server.tags,
            status=server.status,
            metrics=ServerMetrics(
                cpu=server.cpu_usage_pct or 0.0,
                ram=server.ram_usage_pct or 0.0,
                disk=server.disk_usage_pct or 0.0,
                uptime=server.uptime or "Offline",
                docker_status=server.docker_status or "Not Installed",
            ),
            created_at=server.created_at,
        )


class ServerListResponse(CamelModel):
    servers: list[ServerResponse]
    total: int


class SSHTestResponse(CamelModel):
    server_id: UUID
    ssh_connected: bool
    latency_ms: int
    docker_installed: bool
    status: str
    host_key_fingerprint: Optional[str] = None
    host_key_trusted: bool = False
