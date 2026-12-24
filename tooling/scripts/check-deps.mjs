#!/usr/bin/env node
/**
 * Enforces Section 3 Package Dependency Rules from the HunchLabs Architecture v1.1 spec.
 * - packages/domain must not depend on frameworks, Prisma, Redis, or providers.
 * - packages/contracts must only depend on zod and primitive types.
 * - packages/money (shared by api + worker) must not depend on NestJS, BullMQ/Redis, Next.js or UI.
 * - packages/application must not depend on HTTP controllers, UI, or @hunchlabs/database / @prisma/client.
 * - apps/web, apps/admin, packages/ui must not depend on @hunchlabs/database or @prisma/client.
 */
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();

const rules = [
  {
    target: 'packages/domain',
    forbidden: ['@prisma/client', '@hunchlabs/database', 'next', '@nestjs/common', '@nestjs/core', 'bullmq', 'ioredis'],
  },
  {
    target: 'packages/contracts',
    forbidden: ['@prisma/client', '@hunchlabs/database', 'next', '@nestjs/common', '@nestjs/core', 'bullmq', 'ioredis'],
  },
  {
    // Shared by apps/api and apps/worker: framework-free so neither app's runtime leaks in.
    target: 'packages/money',
    forbidden: ['next', 'react', '@hunchlabs/ui', '@nestjs/common', '@nestjs/core', 'bullmq', 'ioredis'],
  },
  {
    target: 'packages/application',
    forbidden: ['@prisma/client', '@hunchlabs/database', 'next', '@nestjs/common', '@nestjs/core', 'react'],
  },
  {
    target: 'packages/ui',
    forbidden: ['@prisma/client', '@hunchlabs/database', '@nestjs/common', 'bullmq'],
  },
  {
    target: 'apps/web',
    forbidden: ['@prisma/client', '@hunchlabs/database'],
  },
  {
    target: 'apps/admin',
    forbidden: ['@prisma/client', '@hunchlabs/database'],
  },
  {
    target: 'apps/worker',
    forbidden: ['@hunchlabs/ui', 'next', 'react'],
  },
];

let violations = 0;

for (const rule of rules) {
  const pkgJsonPath = path.join(rootDir, rule.target, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    console.error(`Missing package.json at ${rule.target}`);
    violations += 1;
    continue;
  }

  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
    ...(pkg.peerDependencies ?? {}),
  };

  for (const forbidden of rule.forbidden) {
    if (forbidden in allDeps) {
      console.error(`Boundary violation in ${rule.target}/package.json: forbidden dependency "${forbidden}"`);
      violations += 1;
    }
  }
}

if (violations > 0) {
  console.error(`\nFound ${violations} dependency boundary violation(s).`);
  process.exit(1);
}

console.log('All package dependency boundaries verified cleanly.');
