import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@hunchlabs/database';
import { canonicalJson } from '@hunchlabs/domain';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { conflict, isUniqueViolation } from './http';

const TTL_MS = 24 * 60 * 60 * 1000;
const IN_PROGRESS = 0;

export interface IdempotentResult<T> {
  status: number;
  data: T;
  replayed: boolean;
}

/**
 * `Idempotency-Key` handling for 🔑 commands (publish, cancel, amendments, payout accounts,
 * admin interventions), backed by `idempotency_records` (unique on actor × operation × key).
 * The key is claimed before the command runs, so a concurrent duplicate gets 409 instead of a
 * second execution; a failed command releases the claim. Same key + different body → 409
 * IDEMPOTENCY_KEY_REUSED. Successful responses are replayed for 24 h.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async run<T>(
    input: { actorId: string; operation: string; key: string; request: unknown },
    command: () => Promise<{ status: number; data: T }>,
  ): Promise<IdempotentResult<T>> {
    const where = { actorId_operation_key: { actorId: input.actorId, operation: input.operation, key: input.key } };
    const requestHash = createHash('sha256').update(canonicalJson(input.request ?? null)).digest('hex');

    const existing = await this.prisma.idempotencyRecord.findUnique({ where });
    if (existing) {
      if (existing.expiresAt.getTime() > Date.now()) return this.replay<T>(existing, requestHash);
      await this.prisma.idempotencyRecord.delete({ where }).catch(() => undefined);
    }

    try {
      await this.prisma.idempotencyRecord.create({
        data: {
          actorId: input.actorId,
          operation: input.operation,
          key: input.key,
          requestHash,
          statusCode: IN_PROGRESS,
          responseBody: {},
          expiresAt: new Date(Date.now() + TTL_MS),
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await this.prisma.idempotencyRecord.findUnique({ where });
      if (!raced) throw error;
      return this.replay<T>(raced, requestHash);
    }

    try {
      const result = await command();
      await this.prisma.idempotencyRecord.update({
        where,
        data: { statusCode: result.status, responseBody: (result.data ?? null) as Prisma.InputJsonValue },
      });
      return { ...result, replayed: false };
    } catch (error) {
      await this.prisma.idempotencyRecord.delete({ where }).catch(() => undefined);
      throw error;
    }
  }

  private replay<T>(record: { requestHash: string; statusCode: number; responseBody: unknown }, requestHash: string): IdempotentResult<T> {
    if (record.requestHash !== requestHash) {
      throw conflict('This Idempotency-Key was already used with a different request.', undefined, 'IDEMPOTENCY_KEY_REUSED');
    }
    if (record.statusCode === IN_PROGRESS) {
      throw conflict('A request with this Idempotency-Key is still being processed.');
    }
    return { status: record.statusCode, data: record.responseBody as T, replayed: true };
  }
}
