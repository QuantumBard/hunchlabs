import { createHash } from 'node:crypto';

import { HttpStatus } from '@nestjs/common';
import type { AuthenticatedActor, TenantContext } from '@hunchlabs/auth';
import type { PageInfo } from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';
import { canonicalJson } from '@hunchlabs/domain';
import { isMoneyError, type MoneyActor, type MoneyContext } from '@hunchlabs/money';
import { z } from 'zod';

import { ApiException } from '../../common/errors/api.exception';
import type { ApiRequest } from '../../common/request';

/** Runs an engine call and maps `MoneyError` onto the standard error envelope. */
export async function money<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isMoneyError(error)) throw new ApiException(error.status as HttpStatus, error.code, error.message, error.details);
    throw error;
  }
}

export const requestIdOf = (request: ApiRequest): string => request.requestId ?? 'req_unknown';

export const buyerActor = (actor: AuthenticatedActor, request: ApiRequest): MoneyActor & { userId: string } => ({
  userId: actor.userId,
  type: 'USER',
  requestId: requestIdOf(request),
});

export const memberActor = (tenant: TenantContext, request: ApiRequest): MoneyActor & { userId: string } => ({
  userId: tenant.userId,
  type: 'USER',
  requestId: requestIdOf(request),
});

export const staffActor = (actor: AuthenticatedActor, request: ApiRequest): MoneyActor & { userId: string } => ({
  userId: actor.userId,
  type: 'STAFF',
  requestId: requestIdOf(request),
});

/** `{ data, page, requestId }` for cursor lists. */
export function paged<T>(request: ApiRequest, result: { items: T[]; nextCursor: string | null }, limit: number): { data: T[]; page: PageInfo; requestId: string } {
  return { data: result.items, page: { nextCursor: result.nextCursor, hasMore: result.nextCursor !== null, limit }, requestId: requestIdOf(request) };
}

/** Cursor page over an already ordered, bounded list (cursor = last id of the previous page). */
export function pageArray<T extends { id: string }>(items: T[], query: { limit: number; cursor?: string | undefined }): { items: T[]; nextCursor: string | null } {
  const start = query.cursor ? items.findIndex((item) => item.id === query.cursor) + 1 : 0;
  const page = items.slice(start, start + query.limit);
  const more = start + query.limit < items.length;
  return { items: page, nextCursor: more && page.length > 0 ? page[page.length - 1]!.id : null };
}

/** `Idempotency-Key` for 🔑 commands (≤ 128 URL-safe characters). */
export function requireIdempotencyKey(request: ApiRequest): string {
  const key = request.header('idempotency-key')?.trim();
  if (!key) throw new ApiException(HttpStatus.BAD_REQUEST, 'IDEMPOTENCY_KEY_REQUIRED', 'This action needs an Idempotency-Key header.');
  if (key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    throw new ApiException(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Idempotency-Key must be 1–128 URL-safe characters.');
  }
  return key;
}

const IN_PROGRESS = 0;
const TTL_MS = 24 * 3_600_000;

/**
 * Replays 🔑 commands: the key is claimed before the command runs (a concurrent duplicate gets
 * 409), a failed command releases it, the same key with a different body is 409
 * IDEMPOTENCY_KEY_REUSED, and a successful response is replayed for 24 h.
 */
export async function idempotent<T>(
  ctx: MoneyContext,
  input: { actorId: string; operation: string; key: string; request: unknown },
  command: () => Promise<T>,
): Promise<T> {
  const db = ctx.db;
  const where = { actorId_operation_key: { actorId: input.actorId, operation: input.operation, key: input.key } };
  const requestHash = createHash('sha256').update(canonicalJson(input.request ?? null)).digest('hex');
  const replay = (record: { requestHash: string; statusCode: number; responseBody: unknown }): T => {
    if (record.requestHash !== requestHash) {
      throw new ApiException(HttpStatus.CONFLICT, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used with a different request.');
    }
    if (record.statusCode === IN_PROGRESS) throw new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'A request with this Idempotency-Key is still being processed.');
    return record.responseBody as T;
  };
  const existing = await db.idempotencyRecord.findUnique({ where });
  if (existing) {
    if (existing.expiresAt.getTime() > Date.now()) return replay(existing);
    await db.idempotencyRecord.delete({ where }).catch(() => undefined);
  }
  try {
    await db.idempotencyRecord.create({
      data: { ...where.actorId_operation_key, requestHash, statusCode: IN_PROGRESS, responseBody: {}, expiresAt: new Date(Date.now() + TTL_MS) },
    });
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error;
    const raced = await db.idempotencyRecord.findUnique({ where });
    if (!raced) throw error;
    return replay(raced);
  }
  try {
    const result = await money(command);
    await db.idempotencyRecord.update({ where, data: { statusCode: 200, responseBody: JSON.parse(JSON.stringify(result ?? null)) as Prisma.InputJsonValue } });
    return result;
  } catch (error) {
    await db.idempotencyRecord.delete({ where }).catch(() => undefined);
    throw error;
  }
}

// ---------------------------------------------------------------- local request schemas
// (money-specific bodies the shared contracts do not define yet)

export const mockPaymentCompleteSchema = z.object({ outcome: z.enum(['success', 'failure']) }).strict();
// Admin request bodies live in @hunchlabs/contracts (payouts, refunds, grievances, payments, admin).
export const discrepancyQuerySchema = z.object({
  status: z.enum(['OPEN', 'RESOLVED', 'IGNORED']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
});
export const riskSignalQuerySchema = z.object({
  open: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  batchId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
});
