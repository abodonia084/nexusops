# Production Auth Cutover — NexusOps

**Scope:** Enable HttpOnly cookie sessions with CSRF double-submit (Remediation Phase 8).

---

## Prerequisites

- Remediation Phase 1 CSRF middleware deployed.
- TLS terminated at load balancer or reverse proxy.
- SPA and API share parent domain or configured CORS with credentials.

---

## Backend

```env
ENVIRONMENT=production
USE_HTTPONLY_COOKIES=true
CORS_ORIGINS=https://ops.example.com
TRUST_PROXY_HEADERS=true   # if behind NAT / LB
```

Cookies issued on login/refresh:

| Cookie | HttpOnly | Purpose |
|---|---|---|
| `nexusops_access_token` | yes | JWT access token |
| `nexusops_refresh_token` | yes | JWT refresh token |
| CSRF cookie | yes | Double-submit CSRF token |

Mutating requests require header `X-CSRF-Token` matching the CSRF cookie when cookie mode is on.

---

## Frontend

```env
VITE_API_BASE_URL=https://api.example.com/api/v1
VITE_USE_HTTPONLY_COOKIES=true
```

`apiClient` sets `withCredentials: true` automatically. `useAuthStore` stores `csrfToken` from login/refresh and the axios interceptor attaches `X-CSRF-Token`.

Bearer tokens in localStorage remain supported when `USE_HTTPONLY_COOKIES=false` (development default).

---

## Validation checklist

1. Run `backend/tests/test_remediation_phase8.py` — cookie + CSRF assertions.
2. Login via SPA; confirm cookies in browser devtools (HttpOnly, Secure in prod).
3. Trigger mutating action (e.g. create secret) — must succeed with CSRF header.
4. Logout clears cookies and CSRF cookie.
5. Execute `scripts/ops/e2e_api_smoke.sh` against staging with cookie mode enabled.

---

## Rollback

Set `USE_HTTPONLY_COOKIES=false` on API and `VITE_USE_HTTPONLY_COOKIES=false` on SPA; redeploy. Bearer flow resumes immediately.
