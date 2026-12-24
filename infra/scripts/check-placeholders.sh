#!/usr/bin/env bash
# Refuses to deploy an environment whose App Hosting config still contains REPLACE_WITH_*
# placeholders (domain, Supabase ref, publishable key, Turnstile key, project number...).
#
#   check-placeholders.sh <staging|production>
set -euo pipefail

env_name="${1:-}"
[[ "${env_name}" == "staging" || "${env_name}" == "production" ]] || { echo "usage: check-placeholders.sh <staging|production>" >&2; exit 64; }

files=()
for app in web admin; do
  for f in "apps/${app}/apphosting.yaml" "apps/${app}/apphosting.${env_name}.yaml"; do
    [[ -f "${f}" ]] || { echo "error: ${f} is missing" >&2; exit 1; }
    files+=("${f}")
  done
done

# Only uncommented lines count; commented examples may keep placeholders.
if grep -nE '^[^#]*REPLACE_WITH_' "${files[@]}"; then
  echo "error: replace the placeholders above before deploying ${env_name} (see infra/README.md)" >&2
  exit 1
fi
echo "no placeholders left in ${env_name} App Hosting config"
