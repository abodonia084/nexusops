# External Monitoring Runbook — NexusOps API

**Audience:** Platform / SRE operators configuring load balancers, Kubernetes probes, or synthetic monitors.

---

## Probe endpoints

| Probe | Path | Purpose | Success | Failure |
|---|---|---|---|---|
| **Liveness** | `GET /api/v1/health` | Process is running | `200` + `{"status":"Healthy"}` | TCP/refused → restart pod |
| **Readiness** | `GET /api/v1/ready` | PostgreSQL reachable | `200` + `"database":"Healthy"` | `503` → remove from LB pool |

**Do not use `/api/v1/health` for traffic routing decisions.** It does not check the database. A live API process with a down database still returns `200` on `/health`.

**Do not use `/` (root) for orchestrator probes.** It is informational only.

---

## Recommended configuration

### Kubernetes

```yaml
livenessProbe:
  httpGet:
    path: /api/v1/health
    port: 8000
  initialDelaySeconds: 10
  periodSeconds: 15
  failureThreshold: 3

readinessProbe:
  httpGet:
    path: /api/v1/ready
    port: 8000
  initialDelaySeconds: 5
  periodSeconds: 10
  failureThreshold: 2
```

### Docker Compose / reverse proxy

- **Health check (container):** `curl -fsS http://127.0.0.1:8000/api/v1/health`
- **Upstream gate (nginx/Traefik):** poll `/api/v1/ready`; mark upstream down on `503`.

### Synthetic monitors (Datadog, Grafana Cloud, UptimeRobot)

| Monitor | URL | Alert when |
|---|---|---|
| Liveness | `https://ops.example.com/api/v1/health` | Non-200 for 2+ consecutive checks |
| Readiness | `https://ops.example.com/api/v1/ready` | `503` or timeout for 2+ consecutive checks |

Set liveness alert severity **critical** (restart). Set readiness alert severity **warning** (investigate DB; do not restart API unless liveness also fails).

---

## Response shapes

**Liveness (`/api/v1/health`):**

```json
{
  "status": "Healthy",
  "service": "NexusOps Infrastructure Platform API"
}
```

**Readiness (`/api/v1/ready`) — healthy:**

```json
{
  "status": "Healthy",
  "database": "Healthy",
  "database_details": "PostgreSQL 16.x ..."
}
```

**Readiness — database down (`503`):**

```json
{
  "status": "Degraded",
  "database": "Unhealthy",
  "database_details": "<connection error message>"
}
```

---

## Migration from legacy single probe

If monitors currently hit `/api/v1/health` for both restart and traffic decisions:

1. Point **readiness / LB health** to `/api/v1/ready`.
2. Keep **liveness / restart** on `/api/v1/health`.
3. Verify: stop Postgres → `/health` stays 200, `/ready` returns 503.
4. Verify: stop API process → both fail (expected).

---

## Related runbooks

- PostgreSQL HA and offsite backups: `docs/ops/postgresql_ha_backups.md`
- Secret rotation: `docs/ops/secret_rotation_runbook.md`
