# Secret Rotation Runbook — NexusOps Platform

Use this runbook when rotating JWT signing keys, AES master keys, or database credentials in production.

## Scope

| Secret | Rotation impact | Downtime |
|---|---|---|
| `SECRET_KEY` | Invalidates all JWT access + refresh tokens | Users must re-login |
| `AES_MASTER_KEY` | Cannot decrypt existing SSH keys / secret env vars without re-encryption | Planned maintenance |
| `POSTGRES_PASSWORD` | Database connectivity | Brief if connection pool recycles cleanly |

## Pre-rotation checklist

- [ ] Schedule a maintenance window for AES master key rotation (requires re-encryption).
- [ ] Notify users that JWT rotation forces re-login.
- [ ] Take a platform database backup (`pg_dump` or managed backup snapshot).
- [ ] Confirm staging rotation was tested first.

## 1. Rotate `SECRET_KEY` (JWT)

1. Generate a new random string (≥ 64 characters):
   ```bash
   python -c "import secrets; print(secrets.token_urlsafe(64))"
   ```
2. Update the secret in your vault/Kubernetes secret store.
3. Rolling-restart all API replicas with the new `SECRET_KEY`.
4. **Expected:** All active sessions receive `401` on next request; users log in again.
5. Verify:
   ```bash
   curl -s -o /dev/null -w "%{http_code}" https://api.example.com/api/v1/health
   ```

## 2. Rotate `AES_MASTER_KEY` (requires re-encryption)

**Warning:** Changing `AES_MASTER_KEY` without re-encrypting data makes stored SSH keys and secret env vars unreadable.

### Procedure

1. Export all encrypted fields using the **old** key (maintenance script or DB export).
2. Set the **new** `AES_MASTER_KEY` in the secret store.
3. Re-encrypt:
   - `servers.ssh_encrypted_key` for every registered host
   - `env_variables.env_value` where `type = 'Secret'`
4. Rolling-restart API replicas.
5. Run SSH test on one server and reveal one secret env var to confirm decryption works.

### Rollback

Restore the previous `AES_MASTER_KEY` from the vault version history and restart API pods.

## 3. Rotate `POSTGRES_PASSWORD`

1. Change the password in PostgreSQL:
   ```sql
   ALTER USER postgres WITH PASSWORD 'new-strong-password';
   ```
2. Update `POSTGRES_PASSWORD` (and `DATABASE_URL` if used) in the secret store.
3. Rolling-restart API replicas.
4. Verify readiness:
   ```bash
   curl -s https://api.example.com/api/v1/ready
   ```
   Expect `"database": "Healthy"`.

## 4. Post-rotation verification

- [ ] `GET /api/v1/ready` → 200, database Healthy
- [ ] Admin login succeeds
- [ ] `POST /servers/{id}/test-ssh` succeeds on a registered host
- [ ] `GET /secrets/{id}/reveal` succeeds for a Secret variable
- [ ] One test deployment completes with HTTP health probe (if configured)

## Audit trail

Record rotation in your change-management system with:

- Date/time (UTC)
- Secrets rotated
- Operator
- Verification results
- Rollback plan used (if any)

## Emergency contacts

Document your on-call rotation and vault administrator contact here before production go-live.
