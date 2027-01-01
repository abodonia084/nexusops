#!/usr/bin/env bash
# Pre-flight checks before live e2e / production cutover (Remediation Phase 6).
set -euo pipefail

API_BASE="${API_BASE:-http://127.0.0.1:8000/api/v1}"
FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-http://localhost:3000}"

echo "== NexusOps preflight =="
echo "API: ${API_BASE}"

fail=0

check_http() {
  local name="$1"
  local url="$2"
  local expect="${3:-200}"
  local code
  code="$(curl -s -o /tmp/nexusops-preflight-body.txt -w '%{http_code}' "${url}")"
  if [[ "${code}" != "${expect}" ]]; then
    echo "FAIL ${name}: HTTP ${code} (expected ${expect})"
    cat /tmp/nexusops-preflight-body.txt || true
    fail=1
  else
    echo "OK   ${name}: HTTP ${code}"
  fi
}

check_http "liveness" "${API_BASE}/health" 200
check_http "readiness" "${API_BASE}/ready" 200

if command -v alembic >/dev/null 2>&1; then
  echo "OK   alembic present"
else
  echo "WARN alembic not in PATH (run migrations manually)"
fi

echo "Frontend origin (manual): ${FRONTEND_ORIGIN}"
echo "Next: execute docs/ops/e2e_qa_runbook.md on staging hosts."

if [[ "${fail}" -ne 0 ]]; then
  exit 1
fi

echo "Preflight passed."
