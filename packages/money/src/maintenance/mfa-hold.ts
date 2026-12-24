import { audit, systemActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx, type MoneyDb, type MoneyTx } from '../db.js';
import { claimOnce } from '../idempotency.js';
import { addHours } from '../util.js';

export const MFA_RESET_HOLD_ACTION = 'payout.mfa_reset_hold';

/**
 * Lost-authenticator reset (Plan 01 §7.1, Plan 02 §8.1): when staff remove a user's MFA, every
 * organisation where that user is OWNER or ADMIN gets a payout cooling-off until resetAt + 72 h
 * (PAYOUT_ACCOUNT_COOLING_OFF_HOURS): releases are blocked and payout-account changes must wait
 * (`payoutAccountChangeHoldUntil`). Idempotent on the outbox event id.
 */
export async function applyMfaResetHold(
  ctx: MoneyContext,
  input: { eventId: string; userId: string; resetAt: Date },
): Promise<{ organisations: string[]; until: Date } | null> {
  const until = addHours(input.resetAt, ctx.config.payoutAccountCoolingOffHours);
  return inTx(ctx.db, async (tx) => {
    const first = await claimOnce(tx, { operation: 'money:user.mfa_removed', key: input.eventId, now: ctx.now() });
    if (!first) return null;
    const memberships = await tx.membership.findMany({
      where: { userId: input.userId, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
      select: { organisationId: true, role: true },
    });
    for (const membership of memberships) {
      const accounts = await tx.payoutAccount.findMany({ where: { organisationId: membership.organisationId }, select: { id: true, coolingOffUntil: true } });
      for (const account of accounts) {
        if (!account.coolingOffUntil || account.coolingOffUntil.getTime() < until.getTime()) {
          await tx.payoutAccount.update({ where: { id: account.id }, data: { coolingOffUntil: until } });
        }
      }
      await audit(tx, systemActor(`outbox:${input.eventId}`), {
        organisationId: membership.organisationId,
        action: MFA_RESET_HOLD_ACTION,
        resourceType: 'Organisation',
        resourceId: membership.organisationId,
        reason: 'MFA removed for an owner/admin: payout changes and releases on hold',
        metadata: { userId: input.userId, role: membership.role, resetAt: input.resetAt.toISOString(), until: until.toISOString(), eventId: input.eventId },
      });
    }
    return { organisations: memberships.map((m) => m.organisationId), until };
  });
}

/** Latest MFA-reset hold for an organisation that is still in force (null when none). */
export async function payoutAccountChangeHoldUntil(db: MoneyDb | MoneyTx, organisationId: string, now: Date): Promise<Date | null> {
  const rows = await db.auditLog.findMany({
    where: { organisationId, action: MFA_RESET_HOLD_ACTION, createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
    select: { metadata: true },
  });
  let latest: Date | null = null;
  for (const row of rows) {
    const until = (row.metadata as { until?: string } | null)?.until;
    if (!until) continue;
    const at = new Date(until);
    if (at.getTime() > now.getTime() && (!latest || at.getTime() > latest.getTime())) latest = at;
  }
  return latest;
}
