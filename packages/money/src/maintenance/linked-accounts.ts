import type { $Enums } from '@hunchlabs/database';

import { audit, systemActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { inTx } from '../db.js';
import { ProviderError } from '../provider/port.js';

const BUSINESS_TYPE: Record<$Enums.LegalEntityType, string> = {
  INDIVIDUAL: 'individual',
  SOLE_PROPRIETORSHIP: 'proprietorship',
  PARTNERSHIP: 'partnership',
  LLP: 'llp',
  PRIVATE_LIMITED: 'private_limited',
  ONE_PERSON_COMPANY: 'private_limited',
  PUBLIC_LIMITED: 'public_limited',
};

export type LinkedAccountSyncOutcome = 'CREATED' | 'REFRESHED' | 'SKIPPED';

/**
 * `seller.payout_account_verified` consumer: creates (or refreshes) the seller's Route linked
 * account for the organisation's verified primary payout account. Idempotent: an existing
 * linked account for the same payout account is only re-synced.
 */
export async function syncLinkedAccount(ctx: MoneyContext, input: { organisationId: string; eventId: string }): Promise<LinkedAccountSyncOutcome> {
  const account = await ctx.db.payoutAccount.findFirst({
    where: { organisationId: input.organisationId, status: 'VERIFIED' },
    orderBy: [{ isPrimary: 'desc' }, { verifiedAt: 'desc' }],
  });
  if (!account) return 'SKIPPED';
  const now = ctx.now();
  const existing = await ctx.db.providerLinkedAccount.findFirst({ where: { organisationId: input.organisationId, provider: ctx.provider.name, payoutAccountId: account.id } });
  if (existing) {
    const remote = await ctx.provider.fetchLinkedAccount(existing.providerAccountId);
    await ctx.db.providerLinkedAccount.update({
      where: { id: existing.id },
      data: { status: remote.status, lastSyncedAt: now, ...(remote.status === 'ACTIVATED' && !existing.activatedAt ? { activatedAt: now } : {}) },
    });
    return 'REFRESHED';
  }
  const [profile, organisation, owner] = await Promise.all([
    ctx.db.sellerProfile.findUnique({ where: { organisationId: input.organisationId } }),
    ctx.db.organisation.findUniqueOrThrow({ where: { id: input.organisationId }, select: { displayName: true } }),
    ctx.db.membership.findFirst({ where: { organisationId: input.organisationId, role: 'OWNER', status: 'ACTIVE' }, include: { user: { select: { name: true, phoneE164: true, emailNormalized: true } } } }),
  ]);
  if (!profile) return 'SKIPPED';
  const email = profile.supportEmail ?? owner?.user.emailNormalized ?? null;
  const phone = profile.supportPhoneE164 ?? owner?.user.phoneE164 ?? null;
  if (!email || !phone) throw new ProviderError('CONTACT_UNAVAILABLE', 'The seller needs a support email and phone before payments can be enabled', false, null);
  const result = await ctx.provider.createLinkedAccount({
    referenceId: input.organisationId,
    legalName: profile.legalName ?? organisation.displayName,
    businessType: BUSINESS_TYPE[profile.legalEntityType],
    email,
    phone,
    contactName: profile.authorisedSignatoryName ?? owner?.user.name ?? organisation.displayName,
    bank: { holderName: account.accountHolderName, ifsc: account.ifsc, accountNumber: ctx.fields.decrypt(account.accountNumberEnc, `payout-account:${input.organisationId}`) },
    pan: profile.panEnc ? ctx.fields.decrypt(profile.panEnc, `pan:${input.organisationId}`) : null,
    gstin: profile.gstin,
  });
  await inTx(ctx.db, async (tx) => {
    await tx.providerLinkedAccount.upsert({
      where: { provider_providerAccountId: { provider: ctx.provider.name, providerAccountId: result.providerAccountId } },
      create: {
        organisationId: input.organisationId,
        provider: ctx.provider.name,
        providerAccountId: result.providerAccountId,
        status: result.status,
        payoutAccountId: account.id,
        lastSyncedAt: now,
        ...(result.status === 'ACTIVATED' ? { activatedAt: now } : {}),
      },
      update: { status: result.status, payoutAccountId: account.id, lastSyncedAt: now },
    });
    await audit(tx, systemActor(`outbox:${input.eventId}`), {
      organisationId: input.organisationId,
      action: 'seller.linked_account_synced',
      resourceType: 'ProviderLinkedAccount',
      resourceId: result.providerAccountId,
      metadata: { provider: ctx.provider.name, status: result.status, payoutAccountId: account.id, accountLast4: account.accountLast4 },
    });
  });
  return 'CREATED';
}
