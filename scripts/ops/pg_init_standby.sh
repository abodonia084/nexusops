#!/usr/bin/env bash
# Initialize PostgreSQL streaming replica from primary (Remediation Phase 6).
set -euo pipefail

PRIMARY_HOST="${PRIMARY_HOST:?set PRIMARY_HOST}"
PRIMARY_PORT="${PRIMARY_PORT:-5432}"
REPLICATOR_USER="${REPLICATOR_USER:-replicator}"
REPLICATOR_PASSWORD="${REPLICATOR_PASSWORD:?set REPLICATOR_PASSWORD}"
DATA_DIR="${DATA_DIR:-/var/lib/postgresql/data}"

export PGPASSWORD="${REPLICATOR_PASSWORD}"

rm -rf "${DATA_DIR:?}"/*
pg_basebackup -h "${PRIMARY_HOST}" -p "${PRIMARY_PORT}" -U "${REPLICATOR_USER}" -D "${DATA_DIR}" -Fp -Xs -P -R

echo "Standby initialized at ${DATA_DIR}. Start postgres to join replication."
