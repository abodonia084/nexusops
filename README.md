<div align="center">

<img src="docs/assets/nexusops-logo.svg" alt="NexusOps logo" width="96" height="96" />

# NexusOps

**Deployment & infrastructure platform** — SSH hosts, Docker orchestration, secrets, CI/CD, monitoring, and audit logging behind a single RBAC-gated console.

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Stack](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=white)](frontend/)
[![Stack](https://img.shields.io/badge/Backend-FastAPI-009688?logo=fastapi&logoColor=white)](backend/)

[Quick start](#quick-start) · [Import a project](#import-any-project) · [Documentation](docs/README.md) · [Developer Guide](#developer-guide)

</div>

---

## Overview

NexusOps (also *OpsDeck* / DEVOPS CORE) spans four fixed environments: **DEV → SIT → UAT → PROD**.

| Module | Capabilities |
|--------|--------------|
| **Dashboard** | Fleet summary, recent deployments, incidents, audit activity |
| **Servers** | Register/decommission Docker hosts, SSH diagnostics |
| **Applications** | App registry, server mapping, local-first deploy config |
| **Deployments** | Trigger build/deploy pipelines, live WebSocket log streaming |
| **Docker resources** | Containers, images, volumes, networks |
| **Secrets & variables** | Per-app/env store; encrypted secrets with gated reveal |
| **Rollbacks** | Revert to prior successful releases |
| **Monitoring & alerts** | Alert rules, incidents, metrics history |
| **Backups** | Application/database backup jobs |
| **Guide** | In-app developer onboarding (formerly Blueprint) |

**Roles:** Admin · DevOps · Developer · Viewer — enforced server-side via JWT + RBAC.

<p align="center">
  <img src="docs/assets/landing.png" alt="NexusOps dashboard" width="900" />
</p>

---

## Quick start

```bash
cp backend/.env.example backend/.env   # then set SEED_USER_PASSWORD in it
docker compose up -d --build
```

| Service | URL |
|---------|-----|
| Web UI | http://localhost:3000 |
| API / Swagger | http://localhost:8000/docs |
| Health | http://localhost:8000/api/v1/health |

### Without Docker

Needs Python 3.12 or newer, Node 22 and PostgreSQL 16. The app expects PostgreSQL on `localhost:5433` with user and password `postgres`. To use another server, change `POSTGRES_*` in `backend/.env`.

If you don't have a server running, create one just for NexusOps (PostgreSQL won't run as root):

```bash
export PATH="$PATH:/usr/lib/postgresql/16/bin"   # Debian and Ubuntu
echo postgres > /tmp/nexusops-pw
initdb -D ~/nexusops-db -U postgres --pwfile=/tmp/nexusops-pw -A scram-sha-256 -E UTF8 --locale=C.UTF-8
pg_ctl -D ~/nexusops-db -o "-p 5433 -k /tmp" -l ~/nexusops-db.log -w start
PGPASSWORD=postgres createdb -h localhost -p 5433 -U postgres nexusops
```

Start the API:

```bash
cd backend
cp .env.example .env   # then set SEED_USER_PASSWORD in it
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
alembic upgrade head
python scripts/seed_users.py
uvicorn app.main:app --port 8000
```

In a second terminal, start the web UI, then open http://localhost:3000:

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

Deploys, backups, metrics and the Docker screens also need a target host reachable over SSH. Local-first deploys need the `docker` command on this machine too.

### Default users

Seeding creates four demo users for local use. They share the password you set as `SEED_USER_PASSWORD` in `backend/.env` (8 characters or more). Without it, no users are created. Seeding again re-applies the password.

| Role | Email |
|------|-------|
| Admin | `admin@nexusops.internal` |
| DevOps | `devops@nexusops.internal` |
| Developer | `developer@nexusops.internal` |
| Viewer | `viewer@nexusops.internal` |

---

## Import any project

Use the reusable CLI from your application repository path through registration and first deploy:

```bash
cp scripts/project_import/project.example.yaml my-app.nexusops.yaml
# Edit project.root, server, composeConfig, secrets

python scripts/project_import/import_project.py -c my-app.nexusops.yaml full
```

See [docs/ops/project-import-guide.md](docs/ops/project-import-guide.md) and the in-app **Guide** module.

---

## Local-first deploy model

Target hosts often have **no Git**. NexusOps builds on your laptop, uploads artifacts via SFTP, and runs your project's `deploy.sh --artifact` over SSH.

Set `GIT_CREDENTIALS_TOKEN` in `backend/.env` for private Git. The backend container mounts Docker socket in `docker-compose.yml` for local builds.

Details: [docs/architecture/local-first-deployment-model.md](docs/architecture/local-first-deployment-model.md)

---

## Repository structure

```
/
├── backend/                 # FastAPI API, models, services, migrations, tests
├── frontend/                # React SPA (NexusOps UI + favicon)
├── docs/                    # Architecture, ops runbooks, assets/
├── scripts/
│   ├── project_import/      # Reusable project onboarding CLI
│   └── ops/                 # Preflight, e2e smoke, Postgres HA helpers
├── docker-compose.yml       # Local full stack
└── docker-compose.prod.yml  # Production overlay
```

---

## Developer guide

Open the **Guide** tab in the UI after login, or read:

- [docs/ops/project-import-guide.md](docs/ops/project-import-guide.md)
- [scripts/project_import/README.md](scripts/project_import/README.md)
- [docs/README.md](docs/README.md)

---

## Environment variables

### Backend (`backend/.env`)

```bash
cp backend/.env.example backend/.env
```

| Variable | Purpose |
|----------|---------|
| `POSTGRES_*` | Database (host port **5433** with root compose) |
| `SECRET_KEY` / `AES_MASTER_KEY` | JWT + encryption |
| `GIT_CREDENTIALS_TOKEN` | Private Git clone during deploy |
| `CORS_ORIGINS` | Allowed SPA origins |

### Frontend (`frontend/.env`)

| Variable | Purpose |
|----------|---------|
| `VITE_API_BASE_URL` | API base (e.g. `http://127.0.0.1:8000/api/v1`) |

### Packaged release (`backend/.env.package`)

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string |
| `SERVE_FRONTEND` | Serve the built SPA from the backend |
| `FRONTEND_DIST_DIR` | Path to built frontend assets |

> Never commit `.env` files with real secrets.

---

## Running tests

```bash
cd backend && pytest -q
cd frontend && npm run lint && npm test
```

---

## Deployment notes

1. Run `scripts/ops/preflight.sh` on target hosts before cutover.
2. Follow [docs/ops/secrets_management.md](docs/ops/secrets_management.md) for secret injection.
3. Branch strategy: `develop` (integration) · `main` (stable) · `production` (release mirror).
4. Dependabot is **disabled**; delete stale `dependabot/*` branches after closing PRs (enable **Automatically delete head branches** in repo settings).

---

## Documentation index

| Document | Description |
|----------|-------------|
| [docs/product/prd.md](docs/product/prd.md) | Product requirements |
| [docs/architecture/api_specification.md](docs/architecture/api_specification.md) | REST API contract |
| [docs/architecture/security_architecture.md](docs/architecture/security_architecture.md) | RBAC matrix |
| [docs/ops/e2e_qa_runbook.md](docs/ops/e2e_qa_runbook.md) | Live-host QA checklist |

---

## License

[MIT](LICENSE)
