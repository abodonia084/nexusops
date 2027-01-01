# NexusOps documentation

Curated docs for development, architecture, and operations.

## Architecture

| Document | Purpose |
|----------|---------|
| [local-first-deployment-model.md](architecture/local-first-deployment-model.md) | **Primary deploy model** — laptop build, SFTP artifact, no Git on server |
| [api_specification.md](architecture/api_specification.md) | REST API contracts |
| [backend_architecture.md](architecture/backend_architecture.md) | Backend layers and services |
| [database_design.md](architecture/database_design.md) | PostgreSQL schema |
| [erd_diagram.md](architecture/erd_diagram.md) | Entity relationships |
| [security_architecture.md](architecture/security_architecture.md) | Auth, RBAC, encryption |

## Operations

| Document | Purpose |
|----------|---------|
| [project-import-guide.md](ops/project-import-guide.md) | **Onboard any project** — CLI + UI workflow |
| [secrets_management.md](ops/secrets_management.md) | Env vars, Vault, rotation |
| [secret_rotation_runbook.md](ops/secret_rotation_runbook.md) | Secret rotation procedure |
| [production_auth_cutover.md](ops/production_auth_cutover.md) | HttpOnly cookie auth cutover |
| [e2e_qa_runbook.md](ops/e2e_qa_runbook.md) | QA / smoke test runbook |
| [monitoring_runbook.md](ops/monitoring_runbook.md) | Monitoring and alerts |
| [observability_stack.md](ops/observability_stack.md) | Prometheus overlay |
| [postgresql_ha_backups.md](ops/postgresql_ha_backups.md) | Postgres HA and backups |

## Product

| Document | Purpose |
|----------|---------|
| [prd.md](product/prd.md) | Product requirements (authoritative scope) |

## Development

| Document | Purpose |
|----------|---------|
| [Developer Guide (UI)](../frontend/src/components/BlueprintView.tsx) | In-app onboarding — **Guide** module |

## Project import CLI

See [`scripts/project_import/README.md`](../scripts/project_import/README.md) and [`project.example.yaml`](../scripts/project_import/project.example.yaml).
