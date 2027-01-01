# Project import guide

Onboard **any** Docker Compose application to NexusOps using the UI, the in-app **Guide** module, or the reusable CLI.

## Overview

```mermaid
flowchart LR
  A[Your repo on laptop] --> B[NexusOps API]
  B --> C[Register server + app]
  A --> D[import_project.py]
  D --> B
  D --> E[SSH sync deploy/]
  E --> F[Remote host]
  B --> G[Deploy pipeline]
  G --> A
  G --> F
```

## 1. Prepare your repository

Your application should include:

- `docker-compose.yml` (and staging/UAT variants as needed)
- `deploy/scripts/deploy.sh` with `--artifact` support
- Optional: `deploy/nexusops/manifest.yaml` with `nexusops_registration` block

## 2. Configure NexusOps locally

```bash
docker compose up -d --build
```

Set `GIT_CREDENTIALS_TOKEN` in `backend/.env` or `backend/.env.package` for private Git access during deploy. For a Git server with a self-signed certificate, set `GIT_SSL_VERIFY=false`.

### Multi-repo applications

Some apps clone **multiple Git repositories** into one build workspace. Configure `sourceRepositories` in `composeConfig` and mount the local `deploy/` bundle with a local `docker-compose.override.yml`.

## 3. CLI workflow (recommended)

```bash
cp scripts/project_import/project.example.yaml my-app.nexusops.yaml
# Edit project.root to your repo path, server, composeConfig, secrets

python scripts/project_import/import_project.py -c my-app.nexusops.yaml setup
python scripts/project_import/import_project.py -c my-app.nexusops.yaml check
PROJECT_SSH_PASSWORD='...' python scripts/project_import/import_project.py -c my-app.nexusops.yaml sync-deploy
python scripts/project_import/import_project.py -c my-app.nexusops.yaml deploy
```

Or run everything:

```bash
PROJECT_SSH_PASSWORD='...' python scripts/project_import/import_project.py -c my-app.nexusops.yaml full
```

## 4. UI workflow

1. **Servers** — register Docker host with SSH key; run SSH test.
2. **Applications** — register app; use **Compose starter** or **Import manifest** from your repo.
3. **Secrets** — add per-environment variables (Normal + Secret).
4. **Deployments** — trigger build/deploy; watch live logs.

## 5. Environments

| Env | Purpose |
|-----|---------|
| DEV | Local developer sandbox |
| SIT | Shared integration/staging host |
| UAT | Pre-production (isolated path/ports from SIT) |
| PROD | Production workloads |

Each deployed environment needs a `composeConfig` entry with `remotePath`, `composeFile`, `healthPort`, and `remoteDeployScript`.

## 6. Cleanup remote backups

After validating a deploy, remove one-off test backups:

```bash
PROJECT_SSH_PASSWORD='...' python scripts/project_import/import_project.py -c my-app.nexusops.yaml cleanup-backup \
  --path /home/deploy/my-app-staging/backups/pre-nexusops-YYYYMMDDTHHMMSSZ
```

## Related docs

- [local-first-deployment-model.md](../architecture/local-first-deployment-model.md)
- [scripts/project_import/README.md](../../scripts/project_import/README.md)
