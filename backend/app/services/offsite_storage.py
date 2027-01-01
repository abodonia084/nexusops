"""Optional S3 offsite backup storage (Remediation Phase 6 — OPS-03)."""
from __future__ import annotations

import logging
from typing import Optional

from app.config import settings

logger = logging.getLogger(__name__)


class OffsiteStorageError(Exception):
    pass


def _s3_client():
    if not settings.BACKUP_S3_ENABLED:
        raise OffsiteStorageError("S3 offsite storage is disabled.")
    if not settings.BACKUP_S3_BUCKET:
        raise OffsiteStorageError("BACKUP_S3_BUCKET is required when BACKUP_S3_ENABLED=true.")

    try:
        import boto3
    except ImportError as exc:
        raise OffsiteStorageError("boto3 is required for S3 uploads.") from exc

    kwargs: dict = {}
    if settings.AWS_REGION:
        kwargs["region_name"] = settings.AWS_REGION
    if settings.AWS_ACCESS_KEY_ID and settings.AWS_SECRET_ACCESS_KEY:
        kwargs["aws_access_key_id"] = settings.AWS_ACCESS_KEY_ID
        kwargs["aws_secret_access_key"] = settings.AWS_SECRET_ACCESS_KEY
    if settings.BACKUP_S3_ENDPOINT_URL:
        kwargs["endpoint_url"] = settings.BACKUP_S3_ENDPOINT_URL
    return boto3.client("s3", **kwargs)


def build_object_key(*, backup_id: str, filename: str) -> str:
    prefix = (settings.BACKUP_S3_PREFIX or "nexusops-backups").strip("/")
    return f"{prefix}/{backup_id}/{filename}"


def upload_bytes(*, key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
    client = _s3_client()
    bucket = settings.BACKUP_S3_BUCKET
    extra: dict = {"ContentType": content_type}
    if settings.BACKUP_S3_SSE:
        extra["ServerSideEncryption"] = settings.BACKUP_S3_SSE
    client.put_object(Bucket=bucket, Key=key, Body=data, **extra)
    uri = f"s3://{bucket}/{key}"
    logger.info("Uploaded backup artifact to %s", uri)
    return uri


def delete_object(*, uri: Optional[str]) -> None:
    if not uri or not uri.startswith("s3://"):
        return
    if not settings.BACKUP_S3_ENABLED:
        return
    _, _, rest = uri.partition("s3://")
    bucket, _, key = rest.partition("/")
    if not bucket or not key:
        return
    try:
        _s3_client().delete_object(Bucket=bucket, Key=key)
        logger.info("Deleted offsite backup %s", uri)
    except OffsiteStorageError:
        return
    except Exception as exc:
        logger.warning("Failed to delete offsite object %s: %s", uri, exc)
