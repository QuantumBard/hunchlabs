# HunchLabs

India-first, web-first pre-order value, whole-order dispatch, and Assured Batch Capital platform.

> **Product SKU → pre-order value → whole-order dispatch rules → buyer commitments → Batch Capital secured → first batch production → whole-order dispatch & settlement**

## Architecture Baseline (v1.1)

- **Architecture:** Modular monolith first (`apps/api`, `apps/worker`, `apps/web`, `apps/admin`)
- **Monorepo:** `pnpm` workspaces + Turborepo
- **Frontend:** Next.js App Router + TypeScript + Tailwind CSS + shared `@hunchlabs/ui`
- **Backend:** NestJS (Node HTTP adapter default) + REST `/v1` + OpenAPI + Zod validation pipe
- **Database:** Supabase-managed PostgreSQL + Prisma (`@hunchlabs/database`)
- **Async / Queues:** Redis + BullMQ + Transactional Outbox
- **Storage:** Cloudflare R2 (private buckets, signed URLs)
- **Auth:** Supabase Auth (identity) + NestJS RBAC/tenancy enforcement

## Repository Layout

```text
hunchlabs/
├── apps/
│   ├── web/            # Next.js public marketing + founder workspace + respondent portal
│   ├── admin/          # Separate Next.js internal ops & moderation console
│   ├── api/            # NestJS modular monolith API (/v1)
│   └── worker/         # BullMQ processors & transactional outbox publisher
├── packages/
│   ├── ui/             # Accessible shared React components
│   ├── design-tokens/  # Obsidian / Carbon / Slate / Signal Red / Cloud tokens
│   ├── contracts/      # Zod schemas, DTOs, enums, event payloads
│   ├── database/       # Prisma schema, migrations, seeders, repositories
│   ├── domain/         # Framework-independent entities, Money, state machines
│   ├── application/    # Use cases, commands, queries and ports
│   ├── api-client/     # Typed OpenAPI client
│   ├── auth/           # Permission catalogue & session/actor contracts
│   ├── config/         # Shared TS, ESLint, env validation configs
│   ├── email/          # Email templates and rendering
│   ├── analytics/      # Privacy-safe event taxonomy
│   ├── feature-flags/  # Feature flag definitions and entitlements
│   └── test-utils/     # Factories, fixtures and tenant-isolation helpers
├── tooling/            # Scripts, generators, dependency boundary checker
├── infra/              # Docker Compose, deployment configs, monitoring, runbooks
└── docs/               # Product, architecture, ADRs, security, design, legal
```

## Quick Start (Local Development)

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start local PostgreSQL, Redis, and Mailpit:
   ```bash
   pnpm infra:up
   ```
3. Install dependencies and generate Prisma client:
   ```bash
   pnpm install
   pnpm db:generate
   pnpm db:migrate:dev
   pnpm db:seed
   ```
4. Run all applications in development mode:
   ```bash
   pnpm dev
   ```

## Engineering Guardrails

Run `pnpm deps:check` to verify package dependency boundaries (e.g., `domain` has no framework/DB dependencies, `web`/`admin`/`ui` never import `@hunchlabs/database` or `@prisma/client`).
