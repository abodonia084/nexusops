# Live End-to-End QA Runbook — NexusOps

**Last updated:** 2026-06-21 (Remediation Phase 6 — live QA gate)  
**Purpose:** Single checklist consolidating live e2e validation steps from Phases 2–10 handoffs.

---

## Prerequisites

1. Platform stack running (Postgres + API + SPA) — see the Quick start in `README.md`.
2. `alembic upgrade head` applied; set `SEED_USER_PASSWORD`, then seed users: `python scripts/seed_users.py`.
3. At least one **real Linux Docker host** registered with valid SSH key and verified fingerprint.
4. Test personas: Admin, DevOps, Developer, Viewer (seeded credentials).
5. Run `scripts/ops/preflight.sh` against the staging API base URL.

---

## 0. Preflight (Phase 6)

| Step | Action | Expected |
|---|---|---|
| 0.1 | `API_BASE=https://staging.example.com/api/v1 ./scripts/ops/preflight.sh` | Liveness + readiness 200 |
| 0.2 | `GET /metrics/prometheus` | `nexusops_up 1`, `nexusops_db_up 1` |
| 0.3 | Optional observability profile up | Prometheus targets healthy |

---

## 1. Auth & RBAC (Phase 1 / 10)

| Step | Action | Expected |
|---|---|---|
| 1.1 | Login as each seeded user | 200 + JWT; sidebar shows correct role |
| 1.2 | Viewer calls mutating route (e.g. POST deploy) | 403 |
| 1.3 | Logout | Session cleared; audit row `LOGOUT` |
| 1.4 | Refresh token flow | New access token; role claim current |

---

## 2. Servers & SSH (Phase 2)

| Step | Action | Expected |
|---|---|---|
| 2.1 | Register server with SSH key | Encrypted at rest; listed in UI |
| 2.2 | Admin/DevOps: Test SSH | Diagnostics success; audit `TEST_SSH` |
| 2.3 | Developer: Test SSH | 403 in UI and API |
| 2.4 | Wrong host-key fingerprint (staging) | Connection rejected |

---

## 3. Applications & Secrets (Phases 3–4)

| Step | Action | Expected |
|---|---|---|
| 3.1 | Developer creates application | 201; mapped servers/environments saved |
| 3.2 | Create Normal + Secret env var | Secret masked; reveal 403 for Developer |
| 3.3 | Admin/DevOps reveal secret | Decrypted value shown once |

---

## 4. Deployments (Phase 5)

| Step | Action | Expected |
|---|---|---|
| 4.1 | Trigger deploy to DEV on mapped host | 202; WS logs stream; status → Success/Failed |
| 4.2 | Failed HTTP health check | Deployment `Failed` after retries |
| 4.3 | Restart API; fetch deploy logs | Historical logs from DB |

---

## 5. Docker resources (Phase 6)

| Step | Action | Expected |
|---|---|---|
| 5.1 | List containers/images/volumes/networks | Live data from host |
| 5.2 | DevOps start/stop container | Action succeeds; audit row |
| 5.3 | Admin delete image / prune | Resource removed |
| 5.4 | Tail container logs | Log lines returned |
| 5.5 | WebSocket log follow | Live lines stream (`docker logs -f`) |

---

## 6. Monitoring & alerts (Phase 7)

| Step | Action | Expected |
|---|---|---|
| 6.1 | Collect metrics on server | Dashboard/monitoring show values |
| 6.2 | Metrics history API | Time series rows returned |
| 6.3 | Alert rule with `duration_minutes` | Brief spike does not create incident |
| 6.4 | Webhook configured | Notification delivered (or logged skip documented) |

---

## 7. Backups & rollbacks (Phase 8)

| Step | Action | Expected |
|---|---|---|
| 7.1 | Developer triggers Application backup | 202 accepted |
| 7.2 | Viewer triggers backup | 403 |
| 7.3 | Admin/DevOps download artifact | File bytes returned |
| 7.4 | Admin restore (staging) | Background restore queued |
| 7.5 | DevOps rollback to Success deploy | New ROLLBACK deployment |
| 7.6 | S3 offsite enabled (staging) | `offsite_uri` populated on success row |

---

## 8. Dashboard, users, audit (Phase 9)

| Step | Action | Expected |
|---|---|---|
| 8.1 | Dashboard counts | Match DB aggregates |
| 8.2 | Admin changes user role | Audit row; target JWT invalidated if `token_version` bumped |
| 8.3 | Developer lists users | Emails masked except own |
| 8.4 | Audit date filter + pagination | Correct subset and totals |

---

## 9. CI & security (Phase 10)

| Step | Action | Expected |
|---|---|---|
| 9.1 | Push to GitHub | `ci.yml` green (pytest + Vitest + lint) |
| 9.2 | Dependabot PR | Security workflow runs Trivy/CodeQL |
| 9.3 | Production profile | Validator rejects default secrets |

---

## Sign-off template

| Environment | Date | Tester | Pass/Fail | Notes |
|---|---|---|---|---|
| DEV | | | | |
| SIT | | | | |
| UAT | | | | |
| PROD | | | | |
