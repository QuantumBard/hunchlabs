#!/usr/bin/env bash
# Offline sanity checks for the built images (no database needed):
#   - processes run as a non-root user
#   - the entrypoint file exists
#   - the Prisma query engine for the image's platform loads (a connect attempt to a closed port
#     must fail with P1001 "can't reach database", not with a missing-engine/OpenSSL error)
#   - the migrate image's schema engine runs (same P1001 expectation)
#
#   image-sanity.sh <api-image> <worker-image> <migrate-image>
set -euo pipefail

api="${1:?api image}"
worker="${2:?worker image}"
migrate="${3:?migrate image}"
unreachable='postgresql://nobody:nothing@127.0.0.1:1/none?schema=public&connect_timeout=2'

# shellcheck disable=SC2016  # JavaScript source, expanded by node, not the shell
probe='
const fs = require("fs"), path = require("path");
const dbPkg = fs.realpathSync("node_modules/@hunchlabs/database");
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [dbPkg] }));
new PrismaClient().$connect().then(
  () => { console.error("unexpected: connected"); process.exit(1); },
  (e) => {
    const msg = String(e && e.message);
    if (e && e.errorCode === "P1001" || /Can.t reach database server/.test(msg)) { console.log("prisma engine ok (P1001 as expected)"); process.exit(0); }
    console.error(msg); process.exit(1);
  });
'

for image in "${api}" "${worker}"; do
  echo "== ${image}"
  docker run --rm --entrypoint sh "${image}" -c 'test "$(id -u)" != 0 && echo "user $(id -un) ($(id -u))" && test -f dist/main.js && echo "dist/main.js present"'
  docker run --rm -e DATABASE_URL="${unreachable}" -e DIRECT_URL="${unreachable}" --entrypoint node "${image}" -e "${probe}"
done

echo "== ${migrate}"
docker run --rm --entrypoint sh "${migrate}" -c 'test "$(id -u)" != 0 && echo "user $(id -un) ($(id -u))" && test -d /app/prisma/migrations && echo "migrations present"'
out="$(docker run --rm -e DIRECT_URL="${unreachable}" "${migrate}" status 2>&1 || true)"
if grep -q "P1001" <<<"${out}"; then
  echo "schema engine ok (P1001 as expected)"
else
  echo "${out}" >&2
  echo "migrate image: expected P1001 from an unreachable database" >&2
  exit 1
fi
echo "image sanity passed"
