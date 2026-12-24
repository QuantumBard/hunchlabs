#!/usr/bin/env bash
# migration-check (Plan 01 §10.7): run after `prisma migrate deploy` on an EMPTY database.
# The database now holds exactly what the committed migrations produce, so any difference from
# schema.prisma means someone edited the schema without creating a migration (or vice versa).
#
# Needs DATABASE_URL (with ?schema=public). Exit 0 = in sync; non-zero = drift or error.
# Prisma 6 flags; if the repo moves to Prisma 7, update the flags here (one place).
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is not set}"
cd "$(dirname "${BASH_SOURCE[0]}")/../../packages/database"
prisma=(node ./node_modules/prisma/build/index.js)

set +e
"${prisma[@]}" migrate diff \
  --from-url "${DATABASE_URL}" \
  --to-schema-datamodel prisma/schema.prisma \
  --script \
  --exit-code > "${RUNNER_TEMP:-/tmp}/migration-drift.sql"
status=$?
set -e

case "${status}" in
  0)
    echo "migration-check: schema.prisma matches the migration history"
    ;;
  2)
    echo "::error title=Migration drift::schema.prisma differs from what the migrations create. Run 'pnpm db:migrate:dev --create-only' and commit the migration." >&2
    echo "SQL needed to bring the migrated database to schema.prisma:" >&2
    cat "${RUNNER_TEMP:-/tmp}/migration-drift.sql" >&2
    exit 2
    ;;
  *)
    echo "migration-check: prisma migrate diff failed (exit ${status})" >&2
    exit "${status}"
    ;;
esac
