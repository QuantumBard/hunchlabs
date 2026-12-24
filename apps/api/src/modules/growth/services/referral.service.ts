import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';
import type { ReferralAttributionResultDto, ReferralCodeDto, ReferralProgramme } from '@hunchlabs/contracts';
import { Prisma } from '@hunchlabs/database';

import { API_ENV } from '../../../config/api-config.module';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { generateReferralCode, isWaitlistCode } from '../codes';
import { GROWTH_CLOCK } from '../growth.tokens';

/** A referral can be attached only within this many days of the referee's sign-up. */
export const REFERRAL_ATTRIBUTION_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

type OwnerType = 'USER' | 'ORGANISATION';

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Referral codes and attribution (Plan 03 G2/G9, Plan 01 §11.2). This module only records who
 * referred whom and emits `referral.attributed`. Rewards are granted by the money module's
 * ledger, and only when the referee's first batch is DISPATCHED (sellers) or their pre-order
 * completes (buyers) — never for placing a pre-order (Plan 02 §14.3-1).
 */
@Injectable()
export class ReferralService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(GROWTH_CLOCK) private readonly now: () => Date,
  ) {}

  /** The signed-in user's code (buyers refer buyers). */
  async codeForUser(userId: string, programme: ReferralProgramme = 'buyer_to_buyer'): Promise<ReferralCodeDto> {
    return this.getOrCreate('USER', userId, programme);
  }

  /** An organisation's seller-refers-seller code (one per organisation, G9). */
  async codeForOrganisation(organisationId: string): Promise<ReferralCodeDto> {
    return this.getOrCreate('ORGANISATION', organisationId, 'seller_to_seller');
  }

  shareUrl(code: string, programme: ReferralProgramme): string {
    const base = this.env.APP_BASE_URL.replace(/\/+$/, '');
    return programme === 'seller_to_seller' ? `${base}/waitlist?ref=${code}` : `${base}/for-buyers?ref=${code}`;
  }

  private async getOrCreate(ownerType: OwnerType, ownerId: string, programme: ReferralProgramme): Promise<ReferralCodeDto> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await this.prisma.referralCode.findUnique({
        where: { ownerType_ownerId_programme: { ownerType, ownerId, programme } },
      });
      if (existing) return { code: existing.code, programme, shareUrl: this.shareUrl(existing.code, programme) };
      try {
        const created = await this.prisma.referralCode.create({
          data: { code: generateReferralCode(), ownerType, ownerId, programme },
        });
        return { code: created.code, programme, shareUrl: this.shareUrl(created.code, programme) };
      } catch (error) {
        // Either the owner got a code concurrently (re-read) or the random code collided (retry).
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new Error('Could not allocate a referral code');
  }

  /** `POST /v1/referrals/attribute`. */
  async attribute(userId: string, code: string): Promise<ReferralAttributionResultDto> {
    return this.prisma.$transaction((tx) => this.attributeInTx(tx, { userId, code }));
  }

  /**
   * Records the referral inside the caller's transaction (sign-up bootstrap, invite redemption).
   * Idempotent: one attribution per referee and programme. Never throws for a bad code.
   */
  async attributeInTx(tx: PrismaTx, input: { userId: string; code: string }): Promise<ReferralAttributionResultDto> {
    const code = input.code.trim().toUpperCase();
    const notFound: ReferralAttributionResultDto = { attributed: false, outcome: 'CODE_NOT_FOUND', programme: null };
    if (!code || isWaitlistCode(code)) return notFound;

    const referral = await tx.referralCode.findUnique({ where: { code } });
    if (!referral || referral.disabledAt) return notFound;
    const programme = referral.programme as ReferralProgramme;

    if (await this.isOwnCode(tx, referral.ownerType, referral.ownerId, input.userId)) {
      return { attributed: false, outcome: 'SELF_REFERRAL', programme };
    }

    const user = await tx.user.findUnique({ where: { id: input.userId }, select: { createdAt: true } });
    if (!user) return notFound;
    if (this.now().getTime() - user.createdAt.getTime() > REFERRAL_ATTRIBUTION_WINDOW_DAYS * DAY_MS) {
      return { attributed: false, outcome: 'WINDOW_CLOSED', programme };
    }

    const existing = await tx.referralAttribution.findUnique({
      where: { programme_refereeUserId: { programme, refereeUserId: input.userId } },
      select: { id: true },
    });
    if (existing) return { attributed: false, outcome: 'ALREADY_ATTRIBUTED', programme };

    const attribution = await tx.referralAttribution.create({
      data: { referralCodeId: referral.id, refereeUserId: input.userId, programme, status: 'PENDING', attributedAt: this.now() },
      select: { id: true },
    });
    await this.outbox.append(tx, {
      eventType: 'referral.attributed',
      aggregateId: attribution.id,
      payload: {
        referralAttributionId: attribution.id,
        referralCodeId: referral.id,
        refereeUserId: input.userId,
        programme,
      },
    });
    return { attributed: true, outcome: 'ATTRIBUTED', programme };
  }

  /**
   * Links a seller referral to the organisation the referee created, so the reward can be
   * granted when that organisation's first batch is DISPATCHED. Call from organisation creation.
   */
  async linkOrganisation(tx: PrismaTx, input: { userId: string; organisationId: string }): Promise<boolean> {
    const updated = await tx.referralAttribution.updateMany({
      where: { refereeUserId: input.userId, programme: 'seller_to_seller', refereeOrganisationId: null, status: 'PENDING' },
      data: { refereeOrganisationId: input.organisationId },
    });
    return updated.count > 0;
  }

  private async isOwnCode(tx: PrismaTx, ownerType: OwnerType, ownerId: string, userId: string): Promise<boolean> {
    if (ownerType === 'USER') return ownerId === userId;
    const membership = await tx.membership.findFirst({
      where: { organisationId: ownerId, userId, status: 'ACTIVE' },
      select: { id: true },
    });
    return membership !== null;
  }
}
