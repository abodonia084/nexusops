# CLAUDE.md

NexusOps is a deployment and infrastructure console: servers, applications, deployments, Docker resources, secrets, rollbacks, alerts, backups, users and audit logs, across four fixed environments (`DEV`, `SIT`, `UAT`, `PROD`).

## Layout

- `frontend/`: React 19, Vite, TypeScript, Tailwind, TanStack Query, Zustand. API calls live in `src/api/`.
- `backend/`: FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL. Routers in `app/api/v1/`, logic in `app/services/`, queries in `app/repositories/`.
- `scripts/`: project import CLI, ops helpers, Windows package.
- `docs/`: product and architecture docs. Where they differ from the code, trust the code.

## Current state

- Every module is backed by the API and PostgreSQL.
- Deploy, rollback, backup, metrics and Docker actions run over SSH (Paramiko) and the `docker` command line. They have no end-to-end test yet.
- Deploys run as FastAPI background tasks, so a restart interrupts them.
- The CI/CD builder on the Applications page is a simulated preview.

## Commands

| Task | Command |
|---|---|
| Full stack | `docker compose up -d --build` |
| Migrations | `cd backend && alembic upgrade head` |
| Seed users (set `SEED_USER_PASSWORD` in `backend/.env` first) | `cd backend && PYTHONPATH=. python scripts/seed_users.py` |
| API | `cd backend && uvicorn app.main:app --port 8000 --reload` |
| Backend tests (needs PostgreSQL on port 5433 and seeded users) | `cd backend && pytest -q` |
| Frontend | `cd frontend && npm run dev` |
| Frontend checks | `cd frontend && npm run lint && npm test && npm run build` |

## Conventions

- JSON is camelCase, database columns are snake_case. Map them in the Pydantic schemas.
- Roles are Admin, DevOps, Developer and Viewer. Enforce them with `RoleChecker` on the server.
- Write an audit log for every sensitive action. Audit logs are append-only.
- SSH keys and Secret variables are encrypted with AES-256-GCM. Never log credentials: use `app/core/redaction.py`.
