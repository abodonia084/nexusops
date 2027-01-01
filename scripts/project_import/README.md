# Project import CLI

Reusable tooling to onboard **any** Docker Compose project to NexusOps — from your local repository path through server registration, secret cataloguing, remote deploy-bundle sync, and first deployment.

## Quick start

```bash
cp scripts/project_import/project.example.yaml my-app.nexusops.yaml
# Edit project.root, server, application.composeConfig, secrets

python scripts/project_import/import_project.py -c my-app.nexusops.yaml full
```

## Commands

| Command | Description |
|---------|-------------|
| `setup` | Register/update server, application, and secrets via NexusOps API |
| `check` | Readiness report (API registration + local deploy/ dir) |
| `sync-deploy` | SFTP `deploy/` and compose file to remote staging path |
| `bootstrap-env` | Write remote `.env` from project `.env` |
| `backup` | Optional pre-deploy backup (when `backup.enabled: true`) |
| `cleanup-backup` | Remove a remote backup directory (`--path` or `PROJECT_BACKUP_PATH`) |
| `deploy` | Trigger NexusOps deployment |
| `full` | End-to-end: setup → check → sync → bootstrap → deploy |

## Manifest merge

If your repo includes `deploy/nexusops/manifest.yaml` with a `nexusops_registration` block, the CLI merges it into your YAML config automatically (supports `compose_config` / `artifact_config` snake_case keys).

## Environment variables

| Variable | Purpose |
|----------|---------|
| `NEXUSOPS_API_BASE` | API base URL (default `http://127.0.0.1:8000/api/v1`) |
| `NEXUSOPS_USERNAME` / `NEXUSOPS_PASSWORD` | Login credentials. The password is required and has no default |
| `NEXUSOPS_SSH_KEY_PATH` | Deploy key for registering a new server. Required unless `server.sshKeyPath` is set or the server already exists. The CLI never searches for a key itself |
| `PROJECT_SSH_PASSWORD` | Remote host password for sync/backup/cleanup |
| `PROJECT_BACKUP_PATH` | Remote path for `cleanup-backup` |

## Dependencies

```bash
pip install pyyaml paramiko
```

Paramiko is already listed in `backend/requirements.txt`.
