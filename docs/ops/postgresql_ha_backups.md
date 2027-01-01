# PostgreSQL HA, Replication & Offsite Backup Retention

**Scope:** Mitigate the platform database single point of failure (SPOF). Full managed HA (Patroni, RDS Multi-AZ) is typically an ops/infrastructure decision; this document defines the minimum retention and replication strategy NexusOps expects in production.

---

## Current development baseline

Local `docker-compose.yml` runs a **single** Postgres 16 instance (`nexusops-postgres-db`) with a named volume `pgdata`. This is acceptable for development only.

---

## Production target architecture

```text
┌─────────────────┐     streaming      ┌──────────────────┐
│  Primary PG     │ ─── replication ─► │  Standby / replica │
│  (read/write)   │                    │  (read-only failover)│
└────────┬────────┘                    └──────────────────┘
         │
         │ nightly pg_dump + WAL archive (optional)
         ▼
┌─────────────────┐
│ Offsite object  │  S3 / GCS / Azure Blob
│ storage         │  lifecycle: ≥ 30 days retention
└─────────────────┘
```

### Minimum requirements

| Control | Target |
|---|---|
| RPO (max data loss) | ≤ 15 minutes (streaming replication or managed HA) |
| RTO (max downtime) | ≤ 1 hour (documented failover runbook) |
| Offsite backup retention | **≥ 30 days** |
| Backup encryption | At rest (SSE-KMS or equivalent) |
| Restore test | Quarterly restore drill to non-prod |

---

## Option A — Managed PostgreSQL (recommended)

Use AWS RDS Multi-AZ, Azure Database for PostgreSQL Flexible Server (zone redundant), or Google Cloud SQL HA.

1. Enable automated backups with **≥ 30 day** retention.
2. Enable cross-region read replica or backup copy for offsite requirement.
3. Point NexusOps `DATABASE_URL` at the primary endpoint.
4. Configure readiness probe `/api/v1/ready` — it fails when the primary is unreachable.

---

## Option B — Self-managed streaming replication

See `docker-compose.prod.yml` for a **reference** primary + standby layout (ops must supply secrets, volumes, and network isolation).

### Primary setup (summary)

1. Set `wal_level = replica`, `max_wal_senders ≥ 3`, `hot_standby = on`.
2. Create replication role: `CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD '...';`
3. Configure `pg_hba.conf` for standby IP.

### Standby setup (summary)

1. `pg_basebackup -h primary -D /var/lib/postgresql/data -U replicator -P -R`
2. Start standby; verify `pg_is_in_recovery()` on standby.
3. Failover: promote standby (`pg_ctl promote`) and repoint application DSN.

---

## Offsite logical backups (pg_dump)

Run on a schedule independent of application backups (`backup_service.py` backs up **application** databases on remote hosts, not the NexusOps platform DB).

Example cron on a backup worker:

```bash
#!/bin/bash
set -euo pipefail
TS=$(date -u +%Y%m%dT%H%M%SZ)
FILE="nexusops-platform-${TS}.dump"
pg_dump -Fc -h "$PGHOST" -U "$PGUSER" "$PGDATABASE" > "/tmp/${FILE}"
aws s3 cp "/tmp/${FILE}" "s3://nexusops-offsite-backups/platform/${FILE}"
aws s3api put-object-tagging --bucket nexusops-offsite-backups \
  --key "platform/${FILE}" --tagging "TagSet=[{Key=retention-days,Value=30}]"
rm -f "/tmp/${FILE}"
```

Configure S3 lifecycle rule: expire objects under `platform/` after **30 days** (adjust per compliance).

---

## SPOF mitigation checklist

- [ ] Platform DB not a single Docker volume on the API host
- [ ] Automated backups with ≥ 30 day retention
- [ ] Offsite copy (different region/account)
- [ ] Documented failover owner and runbook
- [ ] `/api/v1/ready` wired to orchestrator readiness (see `monitoring_runbook.md`)
- [ ] Quarterly restore test logged

---

## Environment variables (production)

| Variable | Notes |
|---|---|
| `POSTGRES_SERVER` | Primary hostname |
| `POSTGRES_PASSWORD` | From secrets manager — never default `postgres` |
| `DATABASE_URL` | Optional override for connection string |

Validate production secrets via `validate_production_secrets()` (`ENVIRONMENT=production`).
