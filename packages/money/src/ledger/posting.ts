import type { MoneyTx } from '../db.js';
import { assertBalanced, journalTotal, type JournalSpec, type LedgerAccount } from './journals.js';

export class JournalConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JournalConflictError';
  }
}

/**
 * Posts a journal inside the caller's transaction. Idempotent on `idempotencyKey`: re-posting
 * the same spec returns the existing journal; re-using a key for a different journal (type or
 * amount) throws, because that would hide a real double-count. The DB's deferred HL002 trigger
 * re-checks the zero-sum at commit.
 */
export async function postJournal(tx: MoneyTx, spec: JournalSpec): Promise<{ journalId: string; created: boolean }> {
  assertBalanced(spec);
  const existing = await tx.ledgerJournal.findUnique({
    where: { idempotencyKey: spec.idempotencyKey },
    select: { id: true, type: true, entries: { select: { amountMinor: true } } },
  });
  if (existing) {
    const existingTotal = existing.entries.reduce((acc, e) => (e.amountMinor > 0n ? acc + e.amountMinor : acc), 0n);
    if (existing.type !== spec.type || existingTotal !== journalTotal(spec)) {
      throw new JournalConflictError(`Journal ${spec.idempotencyKey} already exists with different content`);
    }
    return { journalId: existing.id, created: false };
  }
  const created = await tx.ledgerJournal.create({
    data: {
      type: spec.type,
      idempotencyKey: spec.idempotencyKey,
      referenceType: spec.referenceType,
      referenceId: spec.referenceId,
      batchId: spec.batchId,
      organisationId: spec.organisationId,
      occurredAt: spec.occurredAt,
      currency: spec.currency ?? 'INR',
      memo: spec.memo ?? null,
      entries: {
        create: spec.entries.map((entry) => ({
          account: entry.account,
          amountMinor: entry.amountMinor,
          batchId: entry.batchId ?? spec.batchId,
          organisationId: entry.organisationId ?? spec.organisationId,
          preorderId: entry.preorderId ?? null,
          currency: spec.currency ?? 'INR',
        })),
      },
    },
    select: { id: true },
  });
  return { journalId: created.id, created: true };
}

export async function postJournals(tx: MoneyTx, specs: readonly JournalSpec[]): Promise<number> {
  let created = 0;
  for (const spec of specs) if ((await postJournal(tx, spec)).created) created += 1;
  return created;
}

export type AccountBalances = Partial<Record<LedgerAccount, bigint>>;

/** Signed balance per account for a batch (or one pre-order of it). */
export async function ledgerBalances(
  tx: MoneyTx,
  scope: { batchId?: string; preorderId?: string; organisationId?: string },
): Promise<AccountBalances> {
  const rows = await tx.ledgerEntry.groupBy({
    by: ['account'],
    where: {
      ...(scope.batchId ? { batchId: scope.batchId } : {}),
      ...(scope.preorderId ? { preorderId: scope.preorderId } : {}),
      ...(scope.organisationId ? { organisationId: scope.organisationId } : {}),
    },
    _sum: { amountMinor: true },
  });
  const out: AccountBalances = {};
  for (const row of rows) out[row.account] = row._sum.amountMinor ?? 0n;
  return out;
}

/** What HunchLabs still owes the buyer of one pre-order (credit balance of BUYER_LIABILITY, as a positive number). */
export async function heldLiabilityForPreorder(tx: MoneyTx, preorderId: string): Promise<bigint> {
  const balances = await ledgerBalances(tx, { preorderId });
  const liability = -(balances.BUYER_LIABILITY ?? 0n);
  return liability > 0n ? liability : 0n;
}
