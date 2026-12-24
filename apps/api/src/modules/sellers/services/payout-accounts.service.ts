import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import type { TenantContext } from '@hunchlabs/auth';
import type { CreatePayoutAccountInput, PayoutAccountDto } from '@hunchlabs/contracts';

import { forbidden, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { KycChecksService } from '../kyc/kyc-checks.service';
import { NAME_MATCH_PASS, NAME_MATCH_REVIEW } from '../kyc/mock-kyc.provider';
import { toPayoutAccountDto } from '../sellers.mappers';
import { FieldCipher } from '../shared/field-cipher';
import { conflict, invalidState } from '../shared/http';
import { addHours } from '../shared/values';
import { SellerPolicyService } from './seller-policy.service';

type PayoutStatus = 'VERIFIED' | 'NAME_MISMATCH_REVIEW' | 'FAILED' | 'PENDING_VERIFICATION';

/** Penny-drop outcome → account status (Plan 02 §3.1 step 5, §8.1). */
export function payoutStatusFor(check: { status: string; nameMatchScore: number | null }): PayoutStatus {
  switch (check.status) {
    case 'PASSED':
      return (check.nameMatchScore ?? 100) >= NAME_MATCH_PASS ? 'VERIFIED' : 'NAME_MISMATCH_REVIEW';
    case 'MISMATCH':
      return (check.nameMatchScore ?? 0) >= NAME_MATCH_REVIEW ? 'NAME_MISMATCH_REVIEW' : 'FAILED';
    case 'FAILED':
      return 'FAILED';
    default:
      return 'PENDING_VERIFICATION';
  }
}

@Injectable()
export class PayoutAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly cipher: FieldCipher,
    private readonly kyc: KycChecksService,
    private readonly policy: SellerPolicyService,
  ) {}

  async list(organisationId: string): Promise<PayoutAccountDto[]> {
    const accounts = await this.prisma.payoutAccount.findMany({
      where: { organisationId },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }],
    });
    return accounts.map(toPayoutAccountDto);
  }

  /**
   * `POST /payout-accounts` 🔑⬆ (OWNER). Runs the penny-drop + name match; a verified account
   * becomes primary. Replacing a verified primary starts the cooling-off window
   * (PAYOUT_ACCOUNT_COOLING_OFF_HOURS): no release goes to an account changed within it.
   * `seller.payout_account_verified` lets the payments module create/update the PA linked account.
   */
  async create(tenant: TenantContext, input: CreatePayoutAccountInput, requestId: string): Promise<PayoutAccountDto> {
    if (tenant.role !== 'OWNER') throw forbidden('PERMISSION_DENIED', 'Only an owner can change the payout account.');
    const [organisation, profile] = await Promise.all([
      this.prisma.organisation.findUnique({ where: { id: tenant.organisationId } }),
      this.prisma.sellerProfile.findUnique({ where: { organisationId: tenant.organisationId } }),
    ]);
    if (!organisation || !profile) throw notFound('Organisation not found.');
    if (organisation.status !== 'ACTIVE' || profile.verificationStatus === 'SUSPENDED' || profile.verificationStatus === 'OFFBOARDED') {
      throw invalidState('A suspended business cannot change its payout account.');
    }

    const existing = await this.prisma.payoutAccount.findMany({ where: { organisationId: tenant.organisationId } });
    const aad = `payout-account:${tenant.organisationId}`;
    const duplicate = existing.find(
      (account) => account.status !== 'DISABLED' && account.ifsc === input.ifsc && this.cipher.decrypt(account.accountNumberEnc, aad) === input.accountNumber,
    );
    if (duplicate) throw conflict('This bank account is already on file.', { reason: 'PAYOUT_ACCOUNT_EXISTS', payoutAccountId: duplicate.id });

    const accountId = randomUUID();
    const check = await this.kyc.run({
      organisationId: tenant.organisationId,
      subjectType: 'PAYOUT_ACCOUNT',
      subjectId: accountId,
      kind: 'BANK_ACCOUNT',
      payload: { accountNumber: input.accountNumber, ifsc: input.ifsc, name: input.accountHolderName, legalName: profile.legalName ?? '' },
      subjectValue: `${input.ifsc}:${input.accountNumber}`,
    });
    const status = payoutStatusFor(check);
    const now = new Date();

    const account = await this.prisma.$transaction(async (tx) => {
      const primary = await tx.payoutAccount.findFirst({ where: { organisationId: tenant.organisationId, isPrimary: true } });
      const becomesPrimary = status === 'VERIFIED';
      // Replacing a verified primary is a change of payout destination → cooling-off (§8.1).
      const coolingOffUntil = becomesPrimary && primary?.status === 'VERIFIED' ? addHours(now, this.policy.payoutCoolingOffHours) : null;
      if (becomesPrimary && primary) {
        await tx.payoutAccount.update({ where: { id: primary.id }, data: { isPrimary: false } });
      }
      const created = await tx.payoutAccount.create({
        data: {
          id: accountId,
          organisationId: tenant.organisationId,
          accountHolderName: input.accountHolderName,
          accountNumberEnc: this.cipher.encrypt(input.accountNumber, aad),
          accountLast4: input.accountNumber.slice(-4),
          ifsc: input.ifsc,
          status,
          verificationCheckId: check.id,
          isPrimary: becomesPrimary,
          coolingOffUntil,
          verifiedAt: becomesPrimary ? now : null,
          createdById: tenant.userId,
        },
      });
      if (becomesPrimary) {
        await this.outbox.append(tx, {
          eventType: 'seller.payout_account_verified',
          aggregateId: tenant.organisationId,
          payload: { organisationId: tenant.organisationId },
        });
      }
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'payout_account.added',
        resourceType: 'PayoutAccount',
        resourceId: created.id,
        requestId,
        metadata: {
          accountLast4: created.accountLast4,
          ifsc: created.ifsc,
          status,
          replacedPrimaryId: becomesPrimary ? (primary?.id ?? null) : null,
          coolingOffUntil: coolingOffUntil?.toISOString() ?? null,
        },
      });
      return created;
    });
    return toPayoutAccountDto(account);
  }
}
