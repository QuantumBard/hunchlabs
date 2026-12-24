import { postgresErrorCode, type Prisma, type PrismaClient } from '@hunchlabs/database';

/** The engine works with any PrismaClient (the API's PrismaService extends it). */
export type MoneyDb = PrismaClient;
export type MoneyTx = Prisma.TransactionClient;

export interface TxOptions {
  timeoutMs?: number;
  /** Retries on serialization failures / deadlocks (40001 / 40P01 / P2034). */
  retries?: number;
}

function isRetryableTxError(error: unknown): boolean {
  const code = postgresErrorCode(error);
  const prismaCode = (error as { code?: unknown } | null)?.code;
  return code === '40001' || code === '40P01' || prismaCode === 'P2034';
}

/** Interactive transaction with sane timeouts and retry on serialization conflicts. */
export async function inTx<T>(db: MoneyDb, fn: (tx: MoneyTx) => Promise<T>, options: TxOptions = {}): Promise<T> {
  const retries = options.retries ?? 3;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db.$transaction(fn, { timeout: options.timeoutMs ?? 30_000, maxWait: 10_000 });
    } catch (error) {
      if (attempt < retries && isRetryableTxError(error)) continue;
      throw error;
    }
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return postgresErrorCode(error) === '23505';
}

/** `SELECT … FOR UPDATE` on one row; returns false when the row does not exist. */
export async function lockRow(tx: MoneyTx, table: 'batches' | 'payments' | 'refunds' | 'payouts' | 'preorders' | 'payment_events' | 'chargebacks' | 'grievances' | 'dispatch_manifests' | 'risk_signals', id: string): Promise<boolean> {
  const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(`SELECT id::text AS id FROM public.${table} WHERE id = $1::uuid FOR UPDATE`, id);
  return rows.length > 0;
}

/** Transaction-scoped advisory lock keyed by an arbitrary string (per-buyer checkout, numbering). */
export async function advisoryLock(tx: MoneyTx, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
