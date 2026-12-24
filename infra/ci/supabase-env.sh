#!/usr/bin/env bash
# Prints the local Supabase stack's URLs and keys as `name=value` lines for $GITHUB_OUTPUT
# (CI e2e job). These are the CLI's local development defaults, not secrets.
#
#   bash infra/ci/supabase-env.sh >> "$GITHUB_OUTPUT"
#
# Outputs: api_url, db_url, publishable_key, secret_key, anon_key, service_role_key, mailpit_url
set -euo pipefail

status="$(supabase status -o env)"

get() {
  local key
  for key in "$@"; do
    local line
    line="$(grep -E "^${key}=" <<<"${status}" | head -n1 || true)"
    if [[ -n "${line}" ]]; then
      line="${line#*=}"
      line="${line%\"}"
      echo "${line#\"}"
      return 0
    fi
  done
  echo ""
}

echo "api_url=$(get API_URL)"
echo "db_url=$(get DB_URL)"
echo "publishable_key=$(get PUBLISHABLE_KEY)"
echo "secret_key=$(get SECRET_KEY)"
echo "anon_key=$(get ANON_KEY)"
echo "service_role_key=$(get SERVICE_ROLE_KEY)"
echo "mailpit_url=$(get MAILPIT_URL INBUCKET_URL)"
