#!/usr/bin/env bash
# Automated API smoke for live/staging stacks (Remediation Phase 7).
set -euo pipefail

API_BASE="${API_BASE:-http://127.0.0.1:8000/api/v1}"
ADMIN_USER="${ADMIN_USER:-admin@nexusops.internal}"
ADMIN_PASS="${ADMIN_PASS:?set ADMIN_PASS to the admin password}"
VIEWER_USER="${VIEWER_USER:-viewer@nexusops.internal}"
VIEWER_PASS="${VIEWER_PASS:-$ADMIN_PASS}"  # seeded users have one password

json_field() {
  python -c "import json,sys; print(json.load(sys.stdin)['$1'])"
}

echo "== NexusOps API e2e smoke =="
echo "API: ${API_BASE}"

curl -fsS "${API_BASE}/health" | grep -q Healthy
curl -fsS "${API_BASE}/ready" | grep -q Healthy
curl -fsS "${API_BASE}/metrics/prometheus" | grep -q nexusops_up

ADMIN_TOKEN="$(
  curl -fsS -X POST "${API_BASE}/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"username\":\"${ADMIN_USER}\",\"password\":\"${ADMIN_PASS}\"}" | json_field accessToken
)"

curl -fsS -H "Authorization: Bearer ${ADMIN_TOKEN}" "${API_BASE}/dashboard/summary" | grep -q totalServers
curl -fsS -H "Authorization: Bearer ${ADMIN_TOKEN}" "${API_BASE}/audit-logs?limit=5" | grep -q logs
curl -fsS -H "Authorization: Bearer ${ADMIN_TOKEN}" "${API_BASE}/servers" | grep -q servers

VIEWER_TOKEN="$(
  curl -fsS -X POST "${API_BASE}/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"username\":\"${VIEWER_USER}\",\"password\":\"${VIEWER_PASS}\"}" | json_field accessToken
)"

VIEWER_POST_CODE="$(
  curl -s -o /dev/null -w '%{http_code}' -X POST "${API_BASE}/servers" \
    -H "Authorization: Bearer ${VIEWER_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{"name":"deny","hostname":"deny.local","ipAddress":"10.0.0.99","sshPort":22,"sshUsername":"root","sshPrivateKey":"dummy","environment":"DEV"}'
)"
if [[ "${VIEWER_POST_CODE}" != "403" ]]; then
  echo "FAIL viewer POST /servers expected 403, got ${VIEWER_POST_CODE}"
  exit 1
fi

echo "OK   API e2e smoke passed."
