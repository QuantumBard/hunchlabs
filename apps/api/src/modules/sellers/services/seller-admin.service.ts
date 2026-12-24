import { Injectable } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import type { OrganisationDto, ReinstateOrganisationInput, SetSellerTierInput, SuspendOrganisationInput } from '@hunchlabs/contracts';
import { assertBatchTransition, assertSellerVerificationTransition, type SellerTier } from '@hunchlabs/domain';

import { notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { toOrganisationDto } from '../sellers.mappers';
import { invalidState, issue, unprocessable } from '../shared/http';
import { SellerPolicyService } from './seller-policy.service';

/** Staff interventions on sellers (`admin.seller:manage` ⬆, Plan 02 §11.6). Every action is audited with its reason. */
@Injectable()
export class SellerAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly policy: SellerPolicyService,
  ) {}

  async suspend(actor: AuthenticatedActor, organisationId: string, input: SuspendOrganisationInput, requestId: string): Promise<OrganisationDto> {
    const { organisation, profile } = await this.load(organisationId);
    if (organisation.status !== 'ACTIVE') throw invalidState(`The organisation is already ${organisation.status}.`);
    await this.prisma.$transaction(async (tx) => {
      await tx.organisation.update({ where: { id: organisationId }, data: { status: 'SUSPENDED' } });
      if (profile.verificationStatus === 'VERIFIED') {
        assertSellerVerificationTransition('VERIFIED', 'SUSPENDED');
        await tx.sellerProfile.update({ where: { id: profile.id }, data: { verificationStatus: 'SUSPENDED' } });
      }
      let paused = 0;
      if (input.pauseLiveBatches) {
        assertBatchTransition('LIVE', 'PAUSED');
        paused = (await tx.batch.updateMany({ where: { organisationId, status: 'LIVE' }, data: { status: 'PAUSED' } })).count;
      }
      await this.outbox.append(tx, { eventType: 'seller.suspended', aggregateId: organisationId, payload: { organisationId } });
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId,
        action: 'admin.organisation.suspended',
        resourceType: 'Organisation',
        resourceId: organisationId,
        requestId,
        reason: input.reason,
        metadata: { pausedBatches: paused, profileStatus: profile.verificationStatus },
      });
    });
    return this.dto(organisationId);
  }

  async reinstate(actor: AuthenticatedActor, organisationId: string, input: ReinstateOrganisationInput, requestId: string): Promise<OrganisationDto> {
    const { organisation, profile } = await this.load(organisationId);
    if (organisation.status !== 'SUSPENDED') throw invalidState('Only a suspended organisation can be reinstated.');
    await this.prisma.$transaction(async (tx) => {
      await tx.organisation.update({ where: { id: organisationId }, data: { status: 'ACTIVE' } });
      if (profile.verificationStatus === 'SUSPENDED') {
        assertSellerVerificationTransition('SUSPENDED', 'VERIFIED');
        await tx.sellerProfile.update({ where: { id: profile.id }, data: { verificationStatus: 'VERIFIED' } });
      }
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId,
        action: 'admin.organisation.reinstated',
        resourceType: 'Organisation',
        resourceId: organisationId,
        requestId,
        reason: input.reason,
      });
    });
    return this.dto(organisationId);
  }

  /** Tier and caps; values above the tier ceiling from config are refused. */
  async setTier(actor: AuthenticatedActor, organisationId: string, input: SetSellerTierInput, requestId: string): Promise<OrganisationDto> {
    const { profile } = await this.load(organisationId);
    const tier = input.tier as SellerTier;
    const ceiling = this.policy.tierCaps(tier);
    const issues = [];
    const maxLiveBatches = input.maxLiveBatches ?? ceiling.maxLiveBatches;
    const maxBatchTargetMinor = input.maxBatchTargetMinor !== undefined ? BigInt(input.maxBatchTargetMinor) : ceiling.maxBatchTargetMinor;
    if (maxBatchTargetMinor > ceiling.maxBatchTargetMinor) {
      issues.push(issue('CAP_ABOVE_TIER_CEILING', 'maxBatchTargetMinor', `The ${tier} ceiling is ${ceiling.maxBatchTargetMinor} paise`));
    }
    if (input.maxAdvanceBps !== undefined && input.maxAdvanceBps > ceiling.maxAdvanceBps) {
      issues.push(issue('CAP_ABOVE_TIER_CEILING', 'maxAdvanceBps', `The ${tier} advance ceiling is ${ceiling.maxAdvanceBps} bps`));
    }
    if (input.maxAdvanceBps !== undefined && tier !== 'TRUSTED') {
      issues.push(issue('ADVANCE_OVERRIDE_TRUSTED_ONLY', 'maxAdvanceBps', 'Only TRUSTED sellers have an admin-set advance'));
    }
    if (issues.length > 0) throw unprocessable('These caps are not allowed for the tier.', { issues });

    await this.prisma.$transaction(async (tx) => {
      await tx.sellerProfile.update({
        where: { id: profile.id },
        data: {
          tier,
          maxLiveBatches,
          maxBatchTargetMinor,
          maxAdvanceBpsOverride: tier === 'TRUSTED' ? (input.maxAdvanceBps ?? null) : null,
        },
      });
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId,
        action: 'admin.organisation.tier_set',
        resourceType: 'SellerProfile',
        resourceId: profile.id,
        requestId,
        reason: input.reason,
        metadata: {
          from: { tier: profile.tier, maxLiveBatches: profile.maxLiveBatches, maxBatchTargetMinor: profile.maxBatchTargetMinor.toString() },
          to: { tier, maxLiveBatches, maxBatchTargetMinor: maxBatchTargetMinor.toString(), maxAdvanceBps: input.maxAdvanceBps ?? null },
        },
      });
    });
    return this.dto(organisationId);
  }

  private async load(organisationId: string) {
    const organisation = await this.prisma.organisation.findUnique({ where: { id: organisationId }, include: { sellerProfile: true } });
    if (!organisation?.sellerProfile) throw notFound('Organisation not found.');
    return { organisation, profile: organisation.sellerProfile };
  }

  private async dto(organisationId: string): Promise<OrganisationDto> {
    const organisation = await this.prisma.organisation.findUniqueOrThrow({ where: { id: organisationId }, include: { sellerProfile: true } });
    return toOrganisationDto(organisation, organisation.sellerProfile);
  }
}
