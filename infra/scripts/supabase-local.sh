#!/usr/bin/env bash
# Local Supabase stack for HunchLabs (supabase/config.toml, ports 553xx).
#
#   pnpm supabase:setup    create supabase/.env (hook secret) and supabase/signing_keys.json (ES256)
#   pnpm supabase:start    start the stack (runs setup first if needed)
#   pnpm supabase:status   print URLs and keys
#   pnpm supabase:stop     stop the stack (data is kept in Docker volumes)
#
# The CLI version is pinned so every machine gets the same config schema.
set -euo pipefail

SUPABASE_CLI_VERSION="2.122.1"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SUPABASE_DIR="$ROOT/supabase"
ENV_FILE="$SUPABASE_DIR/.env"
KEYS_FILE="$SUPABASE_DIR/signing_keys.json"

supabase() {
  (cd "$ROOT" && npx --yes "supabase@${SUPABASE_CLI_VERSION}" "$@")
}

setup() {
  umask 077
  if [[ ! -f "$ENV_FILE" ]]; then
    local secret
    secret="v1,whsec_$(openssl rand -base64 32)"
    {
      echo "# Local-only secrets for supabase/config.toml. Git-ignored; regenerate with pnpm supabase:setup."
      echo "# Set the API's SEND_SMS_HOOK_SECRET (in .env) to the same value."
      echo "SUPABASE_AUTH_HOOK_SEND_SMS_SECRETS=${secret}"
    } >"$ENV_FILE"
    echo "Created supabase/.env (Send SMS hook secret)."
  fi
  if [[ ! -s "$KEYS_FILE" ]] || [[ "$(tr -d '[:space:]' <"$KEYS_FILE")" == "[]" ]]; then
    # The CLI reads the file before writing and asks before overwriting it.
    echo '[]' >"$KEYS_FILE"
    echo y | supabase gen signing-key --algorithm ES256 >/dev/null
    if [[ ! -s "$KEYS_FILE" ]]; then
      echo "supabase gen signing-key did not write $KEYS_FILE" >&2
      exit 1
    fi
    chmod 600 "$KEYS_FILE"
    echo "Created supabase/signing_keys.json (ES256)."
  fi
}

load_env() {
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
}

print_app_env() {
  cat <<EOF

Point the apps at this stack (put these in .env; values from 'pnpm supabase:status'):
  SUPABASE_URL=http://127.0.0.1:55321
  SUPABASE_JWT_ISSUER=http://127.0.0.1:55321/auth/v1
  SEND_SMS_HOOK_SECRET=<SUPABASE_AUTH_HOOK_SEND_SMS_SECRETS from supabase/.env>
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<Publishable key>
  SUPABASE_SECRET_KEY=<Secret key>
Auth emails: http://127.0.0.1:55324   Studio: http://127.0.0.1:55323
Test phones (code 123456): +919000000001 … +919000000004
EOF
}

cmd="${1:-start}"
shift || true
case "$cmd" in
  setup)
    setup
    ;;
  start)
    setup
    load_env
    supabase start "$@"
    print_app_env
    ;;
  stop | status)
    [[ -f "$ENV_FILE" ]] && load_env
    supabase "$cmd" "$@"
    ;;
  *)
    [[ -f "$ENV_FILE" ]] && load_env
    supabase "$cmd" "$@"
    ;;
esac
