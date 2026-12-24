import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service';

/** `idempotency_records.operation` for Send SMS hook deliveries. */
export const SMS_HOOK_OPERATION = 'auth.send_sms_hook';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Rows must outlive the 24 h counting window. */
const RECORD_TTL_MS = 2 * DAY_MS;
const STATUS_SENDING = 202;
const STATUS_SENT = 200;

export interface SmsSendPolicy {
  perPhoneHourly: number;
  perPhoneDaily: number;
  /** Project-wide SMS budget per rolling 24 h (breaker). */
  dailyBudget: number;
}

export type SmsBlockReason = 'PHONE_HOURLY_CAP' | 'PHONE_DAILY_CAP' | 'DAILY_BUDGET';

export type SmsSendDecision =
  | { kind: 'proceed' }
  | { kind: 'duplicate_sent' }
  | { kind: 'in_flight' }
  | { kind: 'blocked'; reason: SmsBlockReason; retryAfterSec: number };

export interface SmsReservation {
  webhookId: string;
  userId: string;
  /** Salted hash of the E.164 number (never the number itself). */
  phoneHash: string;
  now: Date;
  policy: SmsSendPolicy;
  /** Only asked when the daily budget is exhausted: verified numbers of existing users still get codes. */
  isKnownNumber: () => Promise<boolean>;
}

/**
 * Send ledger for the hook (Plan 01 §3.4/§3.5): idempotency on `webhook-id`, per-phone caps and the
 * project-wide breaker. Kept behind an interface so unit tests use the in-memory version.
 */
export interface SmsSendLog {
  /** Atomically checks the caps for the phone and reserves the webhook id (status "sending"). */
  reserve(input: SmsReservation): Promise<SmsSendDecision>;
  markSent(input: { webhookId: string; userId: string; provider: string; providerMessageId: string }): Promise<void>;
  /** Drops a reservation after a provider failure, so Supabase's retry can send again. */
  release(input: { webhookId: string; userId: string }): Promise<void>;
  /** Codes sent to the user's numbers since `since` (risk feed `otpSmsSendsLast24h`). */
  countSentForUser(userId: string, since: Date): Promise<number>;
}

export const SMS_SEND_LOG = Symbol('SMS_SEND_LOG');

/** Pure cap evaluation shared by both implementations. `sendTimes` = this phone's sends in the last 24 h. */
export function evaluateCaps(
  sendTimes: readonly Date[],
  globalSendsLast24h: number,
  now: Date,
  policy: SmsSendPolicy,
): { reason: SmsBlockReason; retryAfterSec: number } | null {
  const sorted = [...sendTimes].sort((a, b) => a.getTime() - b.getTime());
  const inHour = sorted.filter((at) => now.getTime() - at.getTime() < HOUR_MS);
  if (inHour.length >= policy.perPhoneHourly) {
    return { reason: 'PHONE_HOURLY_CAP', retryAfterSec: secondsUntil(inHour[inHour.length - policy.perPhoneHourly]!, HOUR_MS, now) };
  }
  const inDay = sorted.filter((at) => now.getTime() - at.getTime() < DAY_MS);
  if (inDay.length >= policy.perPhoneDaily) {
    return { reason: 'PHONE_DAILY_CAP', retryAfterSec: secondsUntil(inDay[inDay.length - policy.perPhoneDaily]!, DAY_MS, now) };
  }
  if (globalSendsLast24h >= policy.dailyBudget) return { reason: 'DAILY_BUDGET', retryAfterSec: 3600 };
  return null;
}

function secondsUntil(at: Date, windowMs: number, now: Date): number {
  return Math.max(1, Math.ceil((at.getTime() + windowMs - now.getTime()) / 1000));
}

/** Postgres implementation on `idempotency_records` (no new table; `request_hash` = phone hash). */
@Injectable()
export class PrismaSmsSendLog implements SmsSendLog {
  constructor(private readonly prisma: PrismaService) {}

  reserve(input: SmsReservation): Promise<SmsSendDecision> {
    return this.prisma.$transaction(async (tx) => {
      // Serialise deliveries for the same number so two concurrent hooks cannot both pass the cap.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.phoneHash}, 0))`;

      const existing = await tx.idempotencyRecord.findUnique({
        where: { actorId_operation_key: { actorId: input.userId, operation: SMS_HOOK_OPERATION, key: input.webhookId } },
        select: { statusCode: true },
      });
      if (existing) return existing.statusCode === STATUS_SENT ? { kind: 'duplicate_sent' } : { kind: 'in_flight' };

      const dayAgo = new Date(input.now.getTime() - DAY_MS);
      const [phoneRows, globalCount] = await Promise.all([
        tx.idempotencyRecord.findMany({
          where: { operation: SMS_HOOK_OPERATION, requestHash: input.phoneHash, createdAt: { gt: dayAgo } },
          select: { createdAt: true },
        }),
        tx.idempotencyRecord.count({ where: { operation: SMS_HOOK_OPERATION, createdAt: { gt: dayAgo } } }),
      ]);
      const blocked = evaluateCaps(
        phoneRows.map((row) => row.createdAt),
        globalCount,
        input.now,
        input.policy,
      );
      if (blocked && (blocked.reason !== 'DAILY_BUDGET' || !(await input.isKnownNumber()))) {
        return { kind: 'blocked', ...blocked };
      }

      await tx.idempotencyRecord.create({
        data: {
          actorId: input.userId,
          operation: SMS_HOOK_OPERATION,
          key: input.webhookId,
          requestHash: input.phoneHash,
          statusCode: STATUS_SENDING,
          responseBody: { state: 'sending' },
          createdAt: input.now,
          expiresAt: new Date(input.now.getTime() + RECORD_TTL_MS),
        },
      });
      return { kind: 'proceed' };
    });
  }

  async markSent(input: { webhookId: string; userId: string; provider: string; providerMessageId: string }): Promise<void> {
    await this.prisma.idempotencyRecord.update({
      where: { actorId_operation_key: { actorId: input.userId, operation: SMS_HOOK_OPERATION, key: input.webhookId } },
      data: { statusCode: STATUS_SENT, responseBody: { state: 'sent', provider: input.provider, providerMessageId: input.providerMessageId } },
    });
  }

  async release(input: { webhookId: string; userId: string }): Promise<void> {
    await this.prisma.idempotencyRecord.deleteMany({
      where: { actorId: input.userId, operation: SMS_HOOK_OPERATION, key: input.webhookId, statusCode: STATUS_SENDING },
    });
  }

  countSentForUser(userId: string, since: Date): Promise<number> {
    return this.prisma.idempotencyRecord.count({
      where: { actorId: userId, operation: SMS_HOOK_OPERATION, statusCode: STATUS_SENT, createdAt: { gte: since } },
    });
  }
}

/** In-memory implementation for unit tests and tooling. */
export class InMemorySmsSendLog implements SmsSendLog {
  private readonly rows = new Map<string, { userId: string; phoneHash: string; createdAt: Date; sent: boolean }>();

  async reserve(input: SmsReservation): Promise<SmsSendDecision> {
    const key = `${input.userId}|${input.webhookId}`;
    const existing = this.rows.get(key);
    if (existing) return existing.sent ? { kind: 'duplicate_sent' } : { kind: 'in_flight' };
    const dayAgo = input.now.getTime() - DAY_MS;
    const recent = [...this.rows.values()].filter((row) => row.createdAt.getTime() > dayAgo);
    const blocked = evaluateCaps(
      recent.filter((row) => row.phoneHash === input.phoneHash).map((row) => row.createdAt),
      recent.length,
      input.now,
      input.policy,
    );
    if (blocked && (blocked.reason !== 'DAILY_BUDGET' || !(await input.isKnownNumber()))) return { kind: 'blocked', ...blocked };
    this.rows.set(key, { userId: input.userId, phoneHash: input.phoneHash, createdAt: input.now, sent: false });
    return { kind: 'proceed' };
  }

  async markSent(input: { webhookId: string; userId: string }): Promise<void> {
    const row = this.rows.get(`${input.userId}|${input.webhookId}`);
    if (row) row.sent = true;
  }

  async release(input: { webhookId: string; userId: string }): Promise<void> {
    const key = `${input.userId}|${input.webhookId}`;
    if (this.rows.get(key)?.sent === false) this.rows.delete(key);
  }

  async countSentForUser(userId: string, since: Date): Promise<number> {
    return [...this.rows.values()].filter((row) => row.userId === userId && row.sent && row.createdAt >= since).length;
  }
}
