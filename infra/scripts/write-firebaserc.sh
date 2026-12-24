#!/usr/bin/env bash
# Writes a .firebaserc for one environment from GitHub Environment variables, replacing the
# committed placeholder file inside the CI workspace only (never committed back).
#
#   write-firebaserc.sh <alias>        alias: staging | production
#
# Environment: GCP_PROJECT_ID (the Firebase project id), FIREBASE_HOSTING_API_SITE (Hosting site
# id that serves api.<env-domain>, e.g. hunchlabs-staging-api).
set -euo pipefail

alias_name="${1:-}"
[[ "${alias_name}" == "staging" || "${alias_name}" == "production" ]] || { echo "usage: write-firebaserc.sh <staging|production>" >&2; exit 64; }
: "${GCP_PROJECT_ID:?GCP_PROJECT_ID is not set}"
: "${FIREBASE_HOSTING_API_SITE:?FIREBASE_HOSTING_API_SITE is not set}"

cat > .firebaserc <<EOF
{
  "projects": {
    "default": "${GCP_PROJECT_ID}",
    "${alias_name}": "${GCP_PROJECT_ID}"
  },
  "targets": {
    "${GCP_PROJECT_ID}": {
      "hosting": {
        "api": ["${FIREBASE_HOSTING_API_SITE}"]
      }
    }
  }
}
EOF
node -e 'JSON.parse(require("fs").readFileSync(".firebaserc","utf8"))'
echo "wrote .firebaserc for ${alias_name} (${GCP_PROJECT_ID}, hosting:api -> ${FIREBASE_HOSTING_API_SITE})"
