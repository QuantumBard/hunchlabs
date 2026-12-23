# Architecture Decision Records (ADRs)

Baseline decisions locked in Architecture & Tech Stack Specification v1.1 (14 December 2026):

| ID | Decision | Status | Summary |
|---|---|---|---|
| ADR-001 | Modular monolith | Accepted | One deployable backend codebase (`apps/api`) with strict module boundaries; split services only for proven scaling or ownership needs. |
| ADR-002 | NestJS Node adapter | Accepted | Standard Node HTTP adapter (`@nestjs/platform-express`) by default; Fastify only for a concrete plugin/capability requirement. |
| ADR-003 | PostgreSQL + Prisma | Accepted | Supabase-managed PostgreSQL transactional core; Prisma persistence adapter; raw SQL permitted for measured specialised queries. |
| ADR-004 | Supabase Auth | Accepted for MVP | Managed identity (email/phone OTP); application-level authorization and tenancy remain in NestJS. |
| ADR-005 | Redis + BullMQ | Accepted | Async jobs (`apps/worker`) with transactional outbox, idempotency, retries and failed-job operations. |
| ADR-006 | Cloudflare R2 | Accepted for MVP | Private S3-compatible object storage with short-lived signed URLs; provider adapter isolates storage choice. |
| ADR-007 | REST + OpenAPI | Accepted | Versioned REST `/v1` API; generated TypeScript client (`@hunchlabs/api-client`); no GraphQL for MVP. |
| ADR-008 | AI provider abstraction | Accepted | AI calls remain behind NestJS interfaces; Python/FastAPI service deferred until justified. |
