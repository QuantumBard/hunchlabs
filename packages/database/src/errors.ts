/**
 * SQLSTATE codes raised by the hand-written triggers in the baseline migration
 * (prisma/migrations/*_baseline/migration.sql).
 */
export const DB_ERROR_CODES = {
  IMMUTABLE_ROW: 'HL001',
  LEDGER_UNBALANCED: 'HL002',
  PREORDER_TOTALS_MISMATCH: 'HL003',
  REFUNDS_EXCEED_PAYMENT: 'HL004',
  TERMS_CHILD_FROZEN: 'HL005',
  CHECK_VIOLATION: '23514',
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
} as const;

export type DbErrorCode = (typeof DB_ERROR_CODES)[keyof typeof DB_ERROR_CODES];

/** Extracts a Postgres SQLSTATE from a Prisma error (known request error or raw query error). */
export function postgresErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const candidate = error as { code?: unknown; meta?: { code?: unknown }; message?: unknown };
  const message = typeof candidate.message === 'string' ? candidate.message : '';
  // Trigger errors are prefixed with their code ("HL002: ledger journal … is unbalanced"); this
  // also covers deferred constraint triggers, whose SQLSTATE Prisma does not surface at COMMIT.
  const hl = /\b(HL00\d):/.exec(message);
  if (hl?.[1]) return hl[1];
  if (typeof candidate.meta?.code === 'string' && /^[0-9A-Z]{5}$/.test(candidate.meta.code)) return candidate.meta.code;
  const sqlState = /(?:SQLSTATE|code)[:\s(]+"?([0-9A-Z]{5})"?/.exec(message);
  if (sqlState?.[1]) return sqlState[1];
  if (/violates check constraint/.test(message)) return DB_ERROR_CODES.CHECK_VIOLATION;
  if (candidate.code === 'P2002' || /Unique constraint failed|duplicate key value/.test(message)) return DB_ERROR_CODES.UNIQUE_VIOLATION;
  if (candidate.code === 'P2003' || /Foreign key constraint/.test(message)) return DB_ERROR_CODES.FOREIGN_KEY_VIOLATION;
  return null;
}
