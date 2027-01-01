# Secrets Management — NexusOps Platform

Operational guide for injecting production secrets without committing them to source control.

## Principles

1. **Never commit** `SECRET_KEY`, `AES_MASTER_KEY`, or database credentials to git.
2. **Inject at runtime** via your orchestrator (Kubernetes Secrets, Docker secrets, HashiCorp Vault Agent, AWS Secrets Manager sidecar).
3. **Production startup fails** if known development defaults are detected when `ENVIRONMENT=production`.

## Required production variables

| Variable | Purpose | Minimum length |
|---|---|---|
| `SECRET_KEY` | JWT signing | 32 characters |
| `AES_MASTER_KEY` | AES-256-GCM for SSH keys and secret env vars | 32 characters |
| `POSTGRES_PASSWORD` | Platform database | Must not be `postgres` |
| `CORS_ORIGINS` | Allowed SPA origin(s) | Production HTTPS URL(s) only |
| `ENVIRONMENT` | Hardening profile | `production` |
| `SSH_TRUST_ON_FIRST_USE` | SSH host-key policy | `false` |
| `SECRETS_DIR` | Directory of file-mounted secrets (optional) | Path readable by API process |
| `GIT_CREDENTIALS_TOKEN` | Private HTTPS git clone (optional) | GitHub/GitLab PAT — never log |

## File-mounted secrets (`SECRETS_DIR`)

When `SECRETS_DIR=/run/secrets/nexusops` (or any directory), the API reads:

```
/run/secrets/nexusops/SECRET_KEY
/run/secrets/nexusops/AES_MASTER_KEY
/run/secrets/nexusops/POSTGRES_PASSWORD
```

This matches Kubernetes secret volumes and HashiCorp Vault Agent templates without embedding a Vault SDK in the application.

## Vault KV HTTP fetch (Remediation Phase 6)

Alternatively, the API can pull secrets directly from Vault at startup:

| Variable | Example |
|---|---|
| `VAULT_ADDR` | `https://vault.example.com` |
| `VAULT_TOKEN` | Short-lived token from your orchestrator |
| `VAULT_KV_PATH` | `secret/data/nexusops` (KV v2 path) |

Expected JSON keys inside the secret: `SECRET_KEY`, `AES_MASTER_KEY`, `POSTGRES_PASSWORD`.

File mounts (`SECRETS_DIR`) take precedence when both are configured.

## S3 offsite backups (optional)

| Variable | Purpose |
|---|---|
| `BACKUP_S3_ENABLED` | `true` to upload successful backup artifacts |
| `BACKUP_S3_BUCKET` | Target bucket |
| `BACKUP_S3_PREFIX` | Key prefix (default `nexusops-backups`) |
| `BACKUP_S3_DELETE_ON_EXPIRE` | Delete S3 object when retention expires |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | IAM credentials (or use instance role) |
| `AWS_REGION` | e.g. `us-east-1` |
| `BACKUP_S3_ENDPOINT_URL` | Optional MinIO / compatible endpoint |

Platform DB dumps: set `BACKUP_S3_BUCKET` when running `scripts/ops/pg_backup.sh`.

## Injection patterns

### Kubernetes

```yaml
env:
  - name: SECRET_KEY
    valueFrom:
      secretKeyRef:
        name: nexusops-api-secrets
        key: secret_key
  - name: AES_MASTER_KEY
    valueFrom:
      secretKeyRef:
        name: nexusops-api-secrets
        key: aes_master_key
```

### HashiCorp Vault Agent

Mount secrets into `/vault/secrets/` and export before starting Uvicorn:

```bash
export SECRET_KEY="$(cat /vault/secrets/secret_key)"
export AES_MASTER_KEY="$(cat /vault/secrets/aes_master_key)"
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### AWS Secrets Manager

Use the ECS/EKS secrets integration or a init container that fetches JSON and exports env vars before the API container starts.

## HttpOnly cookie auth

Keep `USE_HTTPONLY_COOKIES=false` until CSRF is validated in staging. When enabling cookies:

1. Set `USE_HTTPONLY_COOKIES=true`
2. Set frontend `VITE_USE_HTTPONLY_COOKIES=true`
3. Confirm the SPA sends `X-CSRF-Token` on mutating requests

## Verification

```bash
ENVIRONMENT=production SECRET_KEY=... AES_MASTER_KEY=... POSTGRES_PASSWORD=... \
  CORS_ORIGINS=https://ops.example.com SSH_TRUST_ON_FIRST_USE=false \
  python -c "from app.config import settings; print(settings.ENVIRONMENT)"
```

Startup should succeed only with non-default secrets and production-safe CORS.
