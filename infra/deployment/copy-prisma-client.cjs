#!/usr/bin/env node
// Copies the generated Prisma client (.prisma/client) from the build workspace into a
// `pnpm deploy` output, next to the deployed copy of @prisma/client.
//
//   node copy-prisma-client.cjs <from-package-dir> <to-package-dir>
//   e.g. node copy-prisma-client.cjs /repo/packages/database /out/api/node_modules/@hunchlabs/database
//
// Why: `pnpm deploy` re-links node_modules, so the client generated during the build is not in
// the output. Re-running `prisma generate` there does not work either: Prisma only accepts an
// @prisma/client that sits next to the `prisma` CLI, and in a deploy tree the CLI (a devDependency)
// is only reachable through pnpm's hidden hoist directory, so Prisma tries `npm i` and fails.
// The build stage and the runtime image use the same base image, so the query engine matches.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

function generatedClientDir(fromPackageDir) {
  const realFrom = fs.realpathSync(fromPackageDir);
  const pkgJson = require.resolve('@prisma/client/package.json', { paths: [realFrom] });
  const clientDir = fs.realpathSync(path.dirname(pkgJson));
  // <virtual-store>/node_modules/@prisma/client  ->  <virtual-store>/node_modules/.prisma
  return path.join(clientDir, '..', '..', '.prisma');
}

const [from, to] = process.argv.slice(2);
if (!from || !to) {
  console.error('usage: copy-prisma-client.cjs <from-package-dir> <to-package-dir>');
  process.exit(64);
}

const src = generatedClientDir(from);
const dst = generatedClientDir(to);
if (!fs.existsSync(path.join(src, 'client', 'default.js'))) {
  console.error(`no generated Prisma client at ${src}; run prisma generate first`);
  process.exit(1);
}

fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });

const engines = fs
  .readdirSync(path.join(dst, 'client'))
  .filter((f) => /query_engine|query-engine/.test(f));
if (engines.length === 0) {
  console.error(`copied client at ${dst} has no query engine for this platform`);
  process.exit(1);
}
console.log(`prisma client: ${src} -> ${dst} (engines: ${engines.join(', ')})`);
