#!/bin/sh
# Entrypoint of the "migrate" image (Cloud Run job "migrate").
#
#   hunchlabs-migrate deploy   apply pending migrations (default; expand/contract only)
#   hunchlabs-migrate status   print migration status; exits non-zero if any are pending/failed
#
# Needs DIRECT_URL: the Supabase *session* pooler (port 5432, IPv4), user prisma.<project-ref>.
# Never point it at the transaction pooler (6543): Prisma Migrate needs session features.
set -eu

: "${DIRECT_URL:?DIRECT_URL is not set (Secret Manager secret DIRECT_URL, session pooler :5432)}"

# schema.prisma also references env("DATABASE_URL"). Migrate only uses directUrl, so
# default DATABASE_URL to DIRECT_URL and avoid mounting the runtime secret into the job.
DATABASE_URL="${DATABASE_URL:-$DIRECT_URL}"
export DATABASE_URL

cmd="${1:-deploy}"
case "$cmd" in
  deploy|status) ;;
  *)
    echo "usage: hunchlabs-migrate [deploy|status]" >&2
    exit 64
    ;;
esac

echo "hunchlabs-migrate: prisma migrate ${cmd} (git sha ${GIT_SHA:-unknown})"
exec node /app/node_modules/prisma/build/index.js migrate "$cmd" --schema /app/prisma/schema.prisma
