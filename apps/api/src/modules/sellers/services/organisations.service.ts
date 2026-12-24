import { Injectable } from '@nestjs/common';
import type { AuthenticatedActor, TenantContext } from '@hunchlabs/auth';
import {
  type CreateOrganisationInput,
  type OrganisationDto,
  organisationSlugSchema,
  RESERVED_ORGANISATION_SLUGS,
  type SlugAvailabilityDto,
  type UpdateOrganisationInput,
} from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import { forbidden, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { ReferralService } from '../../growth';
import { MembershipService } from '../../identity';
import { toOrganisationDto } from '../sellers.mappers';
import { conflict, isUniqueViolation, unprocessable } from '../shared/http';
import { SellerAccessService } from './seller-access.service';
import { SellerPolicyService } from './seller-policy.service';

/** Trademark-sensitive and abusive tokens (Plan 02 §3.4); admin-maintained list later. */
export const SLUG_DENY_TOKENS: readonly string[] = [
  'amazon', 'flipkart', 'meesho', 'myntra', 'nykaa', 'ajio', 'swiggy', 'zomato', 'zepto', 'blinkit',
  'bigbasket', 'paytm', 'phonepe', 'razorpay', 'google', 'apple', 'facebook', 'instagram', 'whatsapp',
  'youtube', 'tata', 'reliance', 'amul', 'nestle', 'haldiram', 'haldirams', 'nike', 'adidas', 'puma',
  'zara', 'ikea', 'official', 'support', 'helpdesk', 'scam', 'fraud', 'porn', 'xxx', 'sex', 'fuck', 'shit',
];

type SlugVerdict = Pick<SlugAvailabilityDto, 'available' | 'reason'>;

/** Syntax, reserved words and deny-list (no database). */
export function staticSlugVerdict(slug: string): SlugVerdict {
  if (!organisationSlugSchema.safeParse(slug).success) {
    return (RESERVED_ORGANISATION_SLUGS as readonly string[]).includes(slug)
      ? { available: false, reason: 'RESERVED' }
      : { available: false, reason: 'INVALID' };
  }
  const tokens = slug.split('-');
  if (tokens.some((token) => SLUG_DENY_TOKENS.includes(token)) || slug.startsWith('hunchlabs')) {
    return { available: false, reason: 'DENY_LISTED' };
  }
  return { available: true, reason: null };
}

@Injectable()
export class OrganisationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly memberships: MembershipService,
    private readonly referrals: ReferralService,
    private readonly access: SellerAccessService,
    private readonly policy: SellerPolicyService,
  ) {}

  async slugAvailability(rawSlug: string): Promise<SlugAvailabilityDto> {
    const slug = rawSlug.trim().toLowerCase();
    const verdict = await this.slugVerdict(slug);
    const suggestions: string[] = [];
    if (!verdict.available && verdict.reason !== 'INVALID') {
      const base = slug.replace(/[^a-z0-9-]/g, '').slice(0, 50).replace(/-+$/, '');
      for (const candidate of [`${base}-co`, `${base}-store`, `${base}-india`, `${base}-studio`, `${base}-makers`, `the-${base}`]) {
        if (suggestions.length >= 5) break;
        if ((await this.slugVerdict(candidate)).available) suggestions.push(candidate);
      }
    }
    return { slug, ...verdict, suggestions };
  }

  async create(actor: AuthenticatedActor, input: CreateOrganisationInput, requestId: string): Promise<OrganisationDto> {
    if (!(await this.access.canCreateOrganisation(actor))) {
      throw forbidden('SELLER_ACCESS_REQUIRED', 'Seller sign-up is invite-only right now. Redeem a seller invite code first.');
    }
    const category = await this.prisma.category.findUnique({ where: { id: input.primaryCategoryId } });
    if (!category || category.status === 'PROHIBITED') {
      throw unprocessable('Choose a category HunchLabs supports.', {
        issues: [{ code: 'CATEGORY_NOT_ALLOWED', path: ['primaryCategoryId'], message: 'Unknown or prohibited category' }],
      });
    }
    const verdict = await this.slugVerdict(input.slug);
    if (!verdict.available) throw conflict('This slug is not available.', { reason: verdict.reason, field: 'slug' });

    const caps = this.policy.tierCaps('NEW');
    try {
      const organisation = await this.prisma.$transaction(async (tx) => {
        const org = await tx.organisation.create({
          data: {
            displayName: input.displayName,
            slug: input.slug,
            primaryCategoryId: input.primaryCategoryId,
            onboardingProfile: (input.onboardingProfile ?? {}) as Prisma.InputJsonValue,
            attribution: (input.attribution ?? {}) as Prisma.InputJsonValue,
            createdById: actor.userId,
          },
        });
        await tx.sellerProfile.create({
          data: {
            organisationId: org.id,
            legalEntityType: input.legalEntityType,
            gstStateCode: input.stateCode,
            tier: 'NEW',
            maxLiveBatches: caps.maxLiveBatches,
            maxBatchTargetMinor: caps.maxBatchTargetMinor,
          },
        });
        await this.memberships.addOwner(tx, org.id, actor.userId, { requestId });
        await this.referrals.linkOrganisation(tx, { userId: actor.userId, organisationId: org.id });
        await this.outbox.append(tx, {
          eventType: 'seller.organisation_created',
          aggregateId: org.id,
          payload: { organisationId: org.id, legalEntityType: input.legalEntityType, primaryCategoryId: input.primaryCategoryId },
        });
        await this.audit.record(tx, {
          actorId: actor.userId,
          organisationId: org.id,
          action: 'organisation.created',
          resourceType: 'Organisation',
          resourceId: org.id,
          requestId,
          metadata: { slug: org.slug, legalEntityType: input.legalEntityType },
        });
        return org;
      });
      const profile = await this.prisma.sellerProfile.findUnique({ where: { organisationId: organisation.id } });
      return toOrganisationDto(organisation, profile);
    } catch (error) {
      if (isUniqueViolation(error, 'slug')) throw conflict('This slug is not available.', { reason: 'TAKEN', field: 'slug' });
      throw error;
    }
  }

  async get(organisationId: string): Promise<OrganisationDto> {
    const organisation = await this.prisma.organisation.findUnique({ where: { id: organisationId }, include: { sellerProfile: true } });
    if (!organisation) throw notFound('Organisation not found.');
    return toOrganisationDto(organisation, organisation.sellerProfile);
  }

  async update(tenant: TenantContext, input: UpdateOrganisationInput, requestId: string): Promise<OrganisationDto> {
    const organisation = await this.prisma.organisation.findUnique({ where: { id: tenant.organisationId } });
    if (!organisation) throw notFound('Organisation not found.');
    if (organisation.status !== 'ACTIVE') {
      throw conflict('A suspended organisation cannot be edited.', undefined, 'INVALID_STATE_TRANSITION');
    }
    const data: Prisma.OrganisationUpdateInput = {};
    const changed: string[] = [];
    if (input.displayName !== undefined && input.displayName !== organisation.displayName) {
      data.displayName = input.displayName;
      changed.push('displayName');
    }
    if (input.website !== undefined) {
      data.website = input.website;
      changed.push('website');
    }
    if (input.onboardingProfile !== undefined) {
      data.onboardingProfile = { ...(organisation.onboardingProfile as Record<string, unknown>), ...input.onboardingProfile } as Prisma.InputJsonValue;
      changed.push('onboardingProfile');
    }
    if (input.logoAssetId !== undefined) {
      if (input.logoAssetId !== null) {
        const asset = await this.prisma.asset.findFirst({
          where: { id: input.logoAssetId, organisationId: tenant.organisationId, visibility: 'PUBLIC', uploadCompletedAt: { not: null } },
        });
        if (!asset || asset.scanStatus === 'QUARANTINED') {
          throw unprocessable('The logo must be an uploaded public image.', {
            issues: [{ code: 'INVALID_ASSET', path: ['logoAssetId'], message: 'Unknown, private or quarantined asset' }],
          });
        }
      }
      data.logoAssetId = input.logoAssetId;
      changed.push('logoAssetId');
    }
    const slugChange = input.slug !== undefined && input.slug !== organisation.slug ? input.slug : null;
    if (slugChange) {
      if (organisation.slugLockedAt) {
        throw conflict('The slug is locked because a batch has gone live. Contact support to change it.', { reason: 'SLUG_LOCKED' });
      }
      const verdict = await this.slugVerdict(slugChange, organisation.id);
      if (!verdict.available) throw conflict('This slug is not available.', { reason: verdict.reason, field: 'slug' });
      data.slug = slugChange;
      changed.push('slug');
    }
    if (changed.length === 0) return this.get(organisation.id);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.organisation.update({ where: { id: organisation.id }, data });
        if (slugChange) {
          // Old slugs keep redirecting (308) and cannot be claimed by another organisation.
          await tx.organisationSlugHistory.deleteMany({ where: { organisationId: organisation.id, oldSlug: slugChange } });
          await tx.organisationSlugHistory.create({
            data: { organisationId: organisation.id, oldSlug: organisation.slug, changedById: tenant.userId },
          });
        }
        await this.audit.record(tx, {
          actorId: tenant.userId,
          organisationId: organisation.id,
          action: 'organisation.updated',
          resourceType: 'Organisation',
          resourceId: organisation.id,
          requestId,
          metadata: { fields: changed, ...(slugChange ? { oldSlug: organisation.slug, newSlug: slugChange } : {}) },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('This slug is not available.', { reason: 'TAKEN', field: 'slug' });
      throw error;
    }
    return this.get(organisation.id);
  }

  /** Static rules plus "taken" (current slugs and slug history of other organisations). */
  private async slugVerdict(slug: string, ownOrganisationId?: string): Promise<SlugVerdict> {
    const verdict = staticSlugVerdict(slug);
    if (!verdict.available) return verdict;
    const [current, historic] = await Promise.all([
      this.prisma.organisation.findUnique({ where: { slug }, select: { id: true } }),
      this.prisma.organisationSlugHistory.findUnique({ where: { oldSlug: slug }, select: { organisationId: true } }),
    ]);
    if (current && current.id !== ownOrganisationId) return { available: false, reason: 'TAKEN' };
    if (historic && historic.organisationId !== ownOrganisationId) return { available: false, reason: 'TAKEN' };
    return { available: true, reason: null };
  }
}
