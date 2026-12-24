/**
 * Test-database helpers (`@hunchlabs/database/testing`). Integration tests run against a
 * SEPARATE local database (default `hunchlabs_test`), never the dev database: `prepareTestDatabase`
 * creates it when missing, recreates it when its migration history no longer matches the files
 * on disk, and applies `prisma migrate deploy`. Concurrent callers (parallel test packages)
 * serialise on an advisory lock.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaClient } from '@prisma/client';

export const DEFAULT_TEST_DATABASE_URL = 'postgresql://hunchlabs:hunchlabs@localhost:5432/hunchlabs_test?schema=public';

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_DIR = join(PACKAGE_ROOT, 'prisma', 'migrations');
const SCHEMA_PATH = join(PACKAGE_ROOT, 'prisma', 'schema.prisma');
const LOCK_KEY = 72_707_370; // arbitrary; distinct from Prisma Migrate's own advisory lock

/**
 * `TEST_DATABASE_URL`, else `DATABASE_URL` with `_test` appended to the database name (CI's
 * service container), else `hunchlabs_test` on the local Docker Postgres. Whatever the source,
 * `prepareTestDatabase` refuses non-local hosts and names without the `_test` suffix.
 */
export function testDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.TEST_DATABASE_URL) return env.TEST_DATABASE_URL;
  if (env.DATABASE_URL) {
    try {
      const url = new URL(env.DATABASE_URL);
      const name = databaseName(url);
      if (name && ['localhost', '127.0.0.1'].includes(url.hostname)) {
        url.pathname = `/${encodeURIComponent(name.endsWith('_test') ? name : `${name}_test`)}`;
        return url.toString();
      }
    } catch {
      // fall through to the default
    }
  }
  return DEFAULT_TEST_DATABASE_URL;
}

function databaseName(url: URL): string {
  return decodeURIComponent(url.pathname.replace(/^\//, ''));
}

function assertSafeTestDatabase(url: URL): void {
  const name = databaseName(url);
  if (!/_test$/.test(name)) {
    throw new Error(`Refusing to prepare "${name}": test database names must end with "_test"`);
  }
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
    throw new Error(`Refusing to prepare a non-local test database (${url.hostname})`);
  }
}

function localMigrations(): Array<{ name: string; checksum: string }> {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(MIGRATIONS_DIR, entry.name, 'migration.sql')))
    .map((entry) => ({
      name: entry.name,
      checksum: createHash('sha256').update(readFileSync(join(MIGRATIONS_DIR, entry.name, 'migration.sql'))).digest('hex'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function appliedMigrations(url: string): Promise<Array<{ name: string; checksum: string; finished: boolean }> | null> {
  const client = new PrismaClient({ datasourceUrl: url });
  try {
    const exists = await client.$queryRaw<Array<{ exists: boolean }>>`
      SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS exists`;
    if (!exists[0]?.exists) return null;
    const rows = await client.$queryRaw<Array<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>>`
      SELECT migration_name, checksum, finished_at, rolled_back_at FROM public._prisma_migrations ORDER BY migration_name`;
    return rows
      .filter((row) => row.rolled_back_at === null)
      .map((row) => ({ name: row.migration_name, checksum: row.checksum, finished: row.finished_at !== null }));
  } finally {
    await client.$disconnect();
  }
}

function runMigrateDeploy(url: string): void {
  const require = createRequire(import.meta.url);
  const prismaCli = require.resolve('prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', SCHEMA_PATH], {
    cwd: PACKAGE_ROOT,
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
  });
}

export interface PrepareTestDatabaseResult {
  url: string;
  action: 'up-to-date' | 'migrated' | 'recreated';
}

/** Creates/migrates the local test database. Safe to call from several processes at once. */
export async function prepareTestDatabase(url: string = testDatabaseUrl()): Promise<PrepareTestDatabaseResult> {
  const target = new URL(url);
  assertSafeTestDatabase(target);
  const name = databaseName(target);

  const admin = new URL(url);
  admin.pathname = '/postgres';
  admin.search = '?connection_limit=1';
  const adminClient = new PrismaClient({ datasourceUrl: admin.toString() });

  try {
    await adminClient.$executeRawUnsafe(`SELECT pg_advisory_lock(${LOCK_KEY})`);
    const found = await adminClient.$queryRaw<Array<{ datname: string }>>`SELECT datname FROM pg_database WHERE datname = ${name}`;
    let action: PrepareTestDatabaseResult['action'] = 'up-to-date';

    if (found.length > 0) {
      const local = localMigrations();
      const applied = await appliedMigrations(url);
      const matches =
        applied !== null &&
        applied.every((row) => row.finished && local.some((m) => m.name === row.name && m.checksum === row.checksum));
      if (!matches) {
        await adminClient.$executeRawUnsafe(`DROP DATABASE "${name.replace(/"/g, '""')}" WITH (FORCE)`);
        await adminClient.$executeRawUnsafe(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
        action = 'recreated';
      } else if (applied.length < local.length) {
        action = 'migrated';
      }
    } else {
      await adminClient.$executeRawUnsafe(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
      action = 'recreated';
    }

    if (action !== 'up-to-date') runMigrateDeploy(url);
    return { url, action };
  } finally {
    await adminClient.$executeRawUnsafe(`SELECT pg_advisory_unlock(${LOCK_KEY})`).catch(() => undefined);
    await adminClient.$disconnect();
  }
}
