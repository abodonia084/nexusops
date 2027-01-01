#!/usr/bin/env bash
# Platform PostgreSQL backup helper (Remediation Phase 5 — R2-03 ops).
# Run from cron or a CI job against the platform DB container/host.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups/pg}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="${BACKUP_DIR}/nexusops-${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

PGHOST="${POSTGRES_SERVER:-localhost}"
PGPORT="${POSTGRES_PORT:-5433}"
PGUSER="${POSTGRES_USER:-postgres}"
PGDATABASE="${POSTGRES_DB:-nexusops}"

export PGPASSWORD="${POSTGRES_PASSWORD:-postgres}"

pg_dump -Fc -h "${PGHOST}" -p "${PGPORT}" -U "${PGUSER}" "${PGDATABASE}" -f "${FILE}"
find "${BACKUP_DIR}" -name 'nexusops-*.dump' -mtime +"${RETENTION_DAYS}" -delete

if [[ -n "${BACKUP_S3_BUCKET:-}" ]]; then
  S3_PREFIX="${BACKUP_S3_PREFIX:-platform}"
  S3_KEY="${S3_PREFIX}/$(basename "${FILE}")"
  aws s3 cp "${FILE}" "s3://${BACKUP_S3_BUCKET}/${S3_KEY}"
  echo "Offsite copy: s3://${BACKUP_S3_BUCKET}/${S3_KEY}"
fi

echo "Backup written: ${FILE}"
