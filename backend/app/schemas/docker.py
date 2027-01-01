"""Docker Resources schemas (Phase 6).

Containers/images/volumes/networks are **runtime-only** — they are queried live
from the target host's Docker daemon over SSH and never persisted (CLAUDE.md:
"Container is runtime-only — no DB table"). These schemas therefore describe the
shape of the live data returned to the frontend, in camelCase to match
`frontend/src/types.ts`.
"""
from typing import List, Literal

from pydantic import Field

from app.schemas.base import CamelModel

# --------------------------------------------------------------------------- #
# Containers
# --------------------------------------------------------------------------- #


class ContainerInfo(CamelModel):
    id: str
    server_id: str
    server_name: str
    name: str
    image: str
    status: Literal["running", "stopped", "restarting"]
    uptime: str
    ports: str
    cpu_percent: float = 0.0
    memory_usage: str = "—"


class ContainerListResponse(CamelModel):
    containers: List[ContainerInfo]
    total: int


class ContainerActionRequest(CamelModel):
    action: Literal["start", "stop", "restart"]


class ContainerActionResponse(CamelModel):
    container_name: str
    action: str
    success: bool
    message: str


class ContainerLogsResponse(CamelModel):
    container_name: str
    lines: List[str]


# --------------------------------------------------------------------------- #
# Images
# --------------------------------------------------------------------------- #


class ImageInfo(CamelModel):
    id: str
    repository: str
    tag: str
    size: str
    created: str


class ImageListResponse(CamelModel):
    images: List[ImageInfo]
    total: int


# --------------------------------------------------------------------------- #
# Volumes
# --------------------------------------------------------------------------- #


class VolumeInfo(CamelModel):
    name: str
    driver: str
    scope: str
    size: str = "—"


class VolumeListResponse(CamelModel):
    volumes: List[VolumeInfo]
    total: int


# --------------------------------------------------------------------------- #
# Networks
# --------------------------------------------------------------------------- #


class NetworkInfo(CamelModel):
    name: str
    driver: str
    scope: str
    subnet: str = "—"


class NetworkListResponse(CamelModel):
    networks: List[NetworkInfo]
    total: int


# --------------------------------------------------------------------------- #
# Prune
# --------------------------------------------------------------------------- #


class PruneRequest(CamelModel):
    resource: Literal["images", "volumes", "networks", "containers", "system"] = Field(
        ..., description="Which Docker resource class to prune."
    )


class PruneResponse(CamelModel):
    resource: str
    message: str


class ImageRemoveResponse(CamelModel):
    image_ref: str
    message: str
