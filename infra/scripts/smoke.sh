#!/usr/bin/env bash
# Post-deploy smoke checks (Plan 01 §14 "staging smoke"). Each URL is retried for ~2 minutes
# because App Hosting rollouts and Hosting releases take a moment to go live.
#
# Environment (skip a check by leaving its variable empty):
#   API_RUN_URL      Cloud Run URL of "api" (https://api-<project-number>.asia-south1.run.app)
#   API_PUBLIC_URL   https://api.<env-domain>  (Firebase Hosting site -> Cloud Run rewrite)
#   WEB_URL          https://<env-domain>      (App Hosting "web")
#   ADMIN_URL        https://admin.<env-domain> (App Hosting "admin"; a redirect to sign-in counts)
#   EXPECT_GIT_SHA   optional: if the health payload carries a gitSha, it must equal this
set -euo pipefail

failures=0

# check <url> <allowed-status-regex>
check() {
  local url="$1" allowed="$2" code="000"
  for _ in $(seq 1 24); do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "${url}" || true)"
    if [[ "${code}" =~ ^(${allowed})$ ]]; then
      echo "ok   ${code} ${url}"
      return 0
    fi
    sleep 5
  done
  echo "FAIL ${code} ${url} (expected ${allowed})" >&2
  failures=$((failures + 1))
  return 0
}

check_sha() {
  local url="$1" body
  [[ -z "${EXPECT_GIT_SHA:-}" ]] && return 0
  body="$(curl -sS --max-time 15 "${url}" || true)"
  if [[ "${body}" == *gitSha* && "${body}" != *"${EXPECT_GIT_SHA}"* ]]; then
    echo "FAIL ${url} serves a different gitSha than ${EXPECT_GIT_SHA}" >&2
    failures=$((failures + 1))
  fi
}

if [[ -n "${API_RUN_URL:-}" ]]; then
  check "${API_RUN_URL%/}/v1/health" '200'
  check "${API_RUN_URL%/}/v1/ready" '200'
  check_sha "${API_RUN_URL%/}/v1/health"
fi
if [[ -n "${API_PUBLIC_URL:-}" ]]; then
  check "${API_PUBLIC_URL%/}/v1/health" '200'
fi
if [[ -n "${WEB_URL:-}" ]]; then
  check "${WEB_URL%/}/" '200'
fi
if [[ -n "${ADMIN_URL:-}" ]]; then
  check "${ADMIN_URL%/}/" '200|302|303|307|308'
fi

if (( failures > 0 )); then
  echo "${failures} smoke check(s) failed" >&2
  exit 1
fi
echo "smoke checks passed"
