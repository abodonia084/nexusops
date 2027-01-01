#!/usr/bin/env bash
# Promote PostgreSQL standby to primary (Remediation Phase 6).
set -euo pipefail

DATA_DIR="${DATA_DIR:-/var/lib/postgresql/data}"

if command -v pg_ctl >/dev/null 2>&1; then
  pg_ctl promote -D "${DATA_DIR}"
else
  docker exec "${PG_CONTAINER:-nexusops-postgres-standby}" pg_ctl promote -D /var/lib/postgresql/data
fi

echo "Standby promoted. Repoint NexusOps DATABASE_URL to this host."
