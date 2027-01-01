# Local-First Deployment Model — Architecture Revision

**Status:** Implemented (2026-06-21)  
**Trigger:** Target Docker hosts often have **no Git access**; NexusOps runs **on each developer’s laptop** (VPN → Git + SSH), not as a shared cloud control plane.

This document replaces the implicit assumption in Phase 5 deploy: *“SSH to server → git clone → docker build on server.”*

---

## 1. Problem statement

| Assumption in legacy deploy | Typical reality |
|-----------------------------|-----------------|
| Target Docker host can `git clone` | **Server cannot reach Git** |
| Build runs on target host over SSH | **Build runs on operator laptop** (VPN to Git + Docker Desktop) |
| One shared platform instance | **Each developer runs NexusOps locally** |
| `GIT_CREDENTIALS_TOKEN` on server-side clone | Token belongs on **laptop** where clone happens |

The correct manual pattern:

```
Laptop (git + docker) → export tar → SCP → Server (docker load + compose up, no git)
```

NexusOps adopts the **same topology**.

---

## 2. Target architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Developer laptop (NexusOps local stack)                         │
│  • docker compose: Postgres + API + UI (localhost:3000/8000)    │
│  • VPN → private Git + SSH targets                             │
│  • Docker Desktop (build images locally)                         │
│                                                                  │
│  Deploy pipeline:                                                │
│    1. git clone/checkout  ← local subprocess                     │
│    2. docker compose build ← local Docker socket                 │
│    3. docker save / tar.gz  ← local artifact                      │
│    4. SFTP upload          ← Paramiko to target (no git on host) │
│    5. SSH remote script    ← load + compose up on existing dir   │
│    6. health probe         ← curl host:port over SSH             │
└───────────────────────────────┬─────────────────────────────────┘
                                │ SSH + SFTP only
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  Target Docker host — NO GIT                                     │
│  • Pre-provisioned remote deploy directory                       │
│  • docker compose + .env + pre-synced compose files              │
│  • Receives image tar + optional compose/script updates          │
└─────────────────────────────────────────────────────────────────┘
```

**SSH to server is still required** — for upload artifact, run `deploy.sh`, health check, Docker Resources, backups — **never for `git clone` on the server**.

---

## 3. Deploy execution mode: `local_build_artifact`

Application-level setting (default):

```yaml
deployStrategy: local_build_artifact
# legacy: remote_git_build (opt-in only)
```

**Pipeline steps:**

| Step | Where | Action |
|------|-------|--------|
| VCS | Laptop temp dir | `git clone --branch {ref} {repo}` |
| BUILD | Laptop Docker | `docker compose -f {compose_file} build {services}` |
| PACK | Laptop | `docker save` → `tar.gz` |
| UPLOAD | SFTP | Put archive + compose files to `{remotePath}/` |
| DEPLOY | SSH | `cd {remotePath} && ./deploy/scripts/deploy.sh --artifact {file}` |
| HEALTH | SSH | HTTP probe on configured `healthPort` |

**Key files:** `deploy_service.py`, `local_build_service.py`, `artifact_transfer_service.py`, `ApplicationsView` compose JSON.

---

## 4. Remote deploy directory

Persist on server (created once, no git):

| Environment | Example path pattern |
|-------------|----------------------|
| SIT / staging | `/home/deploy/my-app-staging` |
| Production | `/home/deploy/my-app-prod` |

NexusOps uploads each deploy:

- Image archive (`*.tar.gz`)
- Compose file when changed
- `deploy/scripts/*` when changed

**One-time bootstrap** (manual or `import_project.py sync-deploy`):

- Compose files, `deploy/scripts/`, server `.env`

---

## 5. Operator flow (generic)

| # | Where | Action |
|---|--------|--------|
| 1 | Laptop | Connect VPN |
| 2 | Laptop | `docker compose up` NexusOps |
| 3 | NexusOps UI / CLI | Register server + application |
| 4 | Server (once) | Bootstrap compose + scripts + `.env` |
| 5 | NexusOps | Deploy → SIT → branch/tag |
| 6 | Laptop engine | git clone → compose build → tar → SFTP |
| 7 | Server SSH | `deploy.sh --artifact ...` → health check |

**No git on server at any step.**

---

## 6. Per-developer local NexusOps

Each developer runs their own stack:

```bash
git clone <nexusops-repo>
docker compose up -d --build
cp backend/.env.example backend/.env
# GIT_CREDENTIALS_TOKEN, register SSH keys in UI
```

| Topic | Guidance |
|-------|----------|
| **NexusOps database** | Local Postgres — each dev has own registrations and history |
| **Shared server state** | Same target host — coordinate deploys via team process + audit log |
| **Secrets** | Production secrets in server `.env`; NexusOps catalog drives build-args |
| **VPN** | Required before deploy from UI |

---

## 7. What NOT to do

- Do not install Git on production servers just for NexusOps  
- Do not use **remote_git_build** for hosts without Git  
- Do not run `git pull` on target servers  
- Do not assume one shared NexusOps instance — each developer runs locally  

---

## 8. Related documents

| Doc | Purpose |
|-----|---------|
| [project-import-guide.md](../ops/project-import-guide.md) | Onboard any project |
| [scripts/project_import/README.md](../../scripts/project_import/README.md) | CLI reference |
| [README.md](../../README.md) | Local team deployment model |
