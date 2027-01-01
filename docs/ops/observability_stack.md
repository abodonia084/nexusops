# Observability Stack — NexusOps

**Scope:** Optional Prometheus + Grafana + Loki overlay for platform ops (Remediation Phase 6).

---

## Quick start

```bash
# From repo root — API must be running on host port 8000
docker compose -f docker-compose.yml -f docker-compose.observability.yml --profile observability up -d
```

| Service | URL | Default credentials |
|---|---|---|
| Prometheus | http://localhost:9090 | — |
| Grafana | http://localhost:3001 | admin / `${GRAFANA_ADMIN_PASSWORD:-admin}` |
| Loki | http://localhost:3100 | — |

---

## NexusOps metrics endpoint

The API exposes Prometheus text format at:

```
GET /api/v1/metrics/prometheus
```

Configure scrape target in `ops/prometheus/prometheus.yml`. On Linux Docker, replace `host.docker.internal` with the backend service name if running backend in compose.

---

## Application metrics history

Server CPU/RAM/disk time series remain in PostgreSQL (`server_metrics_history`) and the Monitoring UI. Prometheus aggregates process-level signals; import Grafana dashboards for host-level metrics when `node_exporter` is deployed on Docker hosts.

---

## Log aggregation

Container logs stream live via WebSocket (`docker logs -f`). Forward API/access logs to Loki using your platform log shipper (Promtail, Fluent Bit) — not embedded in the app container.

---

## Production checklist

- [ ] Prometheus retention and alerting rules configured
- [ ] Grafana admin password rotated
- [ ] Loki retention aligned with compliance policy
- [ ] External monitors still use `/api/v1/health` and `/api/v1/ready`
