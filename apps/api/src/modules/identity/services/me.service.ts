import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { type AuthenticatedActor, permissionsForRole } from '@hunchlabs/auth';
import type {
  BootstrapMeInput,
  BuyerProfileDto,
  ConsentPurpose,
  MeDto,
  MeUserDto,
  OrganisationRole,
  SignupMethod,
  UpdateBuyerProfileInput,
  UpdateMeInput,
} from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import { ApiException } from '../../../common/errors/api.exception';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
// Direct file import (not the growth index): growth's controllers import identity's decorators.
import { ReferralService } from '../../growth/services/referral.service';
import type { VerifiedAccessToken } from '../jwt/supabase-jwt.verifier';
import { type ConsentEvidence, ConsentService } from './consent.service';

const SIGNUP_METHODS: Record<string, SignupMethod> = { phone: 'phone_otp', email: 'email_otp', google: 'google' };

type UserRow = Prisma.UserGetPayload<object>;

/** `/v1/me` family (Plan 01 §5.1, §11.3). */
@Injectable()
export class MeService {
  private readonly logger = new Logger('MeService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly consents: ConsentService,
    private readonly outbox: OutboxService,
    /** Growth's referrals (GrowthModule is global). */
    private readonly referrals: ReferralService,
  ) {}

  async get(actor: AuthenticatedActor): Promise<MeDto> {
    const [user, memberships, consent] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: actor.userId } }),
      this.prisma.membership.findMany({
        where: { userId: actor.userId, status: 'ACTIVE', organisation: { status: { not: 'OFFBOARDED' } } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, role: true, organisation: { select: { id: true, slug: true, displayName: true } } },
      }),
      this.consents.requiredStatus(actor.userId),
    ]);

    return {
      provisioned: user !== null,
      needsConsent: user === null || consent.needsConsent || user.ageConfirmedAt === null,
      auth: { userId: actor.userId, email: actor.email, phone: actor.phone },
      user: user ? toMeUser(user) : null,
      session: { sessionId: actor.sessionId, aal: actor.aal, mfaVerified: actor.mfaVerified, mfaEnrolled: actor.mfaEnrolled },
      memberships: memberships.map((membership) => ({
        membershipId: membership.id,
        organisationId: membership.organisation.id,
        organisationSlug: membership.organisation.slug,
        organisationName: membership.organisation.displayName,
        role: membership.role as OrganisationRole,
        permissions: [...permissionsForRole(membership.role as OrganisationRole)],
      })),
      platform: { roles: [...actor.platformRoles], permissions: [...actor.platformPermissions] },
      requiredConsents: consent.requiredConsents,
    };
  }

  /**
   * JIT provisioning: users row + identity + Terms/Privacy consents + 18+ declaration (+ optional
   * marketing opt-ins) in one transaction. Idempotent: a repeat call records only consents that
   * are missing or on an old version, and never emits `user.registered` twice.
   */
  async bootstrap(
    actor: AuthenticatedActor,
    token: VerifiedAccessToken,
    input: BootstrapMeInput,
    evidence: ConsentEvidence,
  ): Promise<{ me: MeDto; created: boolean }> {
    const versions = this.consents.currentVersions();
    if (input.termsVersion !== versions.terms_of_service || input.privacyVersion !== versions.privacy_notice) {
      throw new ApiException(HttpStatus.CONFLICT, 'CONSENT_VERSION_MISMATCH', 'A newer version of the Terms or Privacy notice is in force. Reload and accept it.', {
        currentVersions: { termsOfService: versions.terms_of_service, privacyNotice: versions.privacy_notice },
      });
    }
    if (actor.status === 'SUSPENDED' || actor.status === 'DELETED') {
      throw new ApiException(HttpStatus.FORBIDDEN, 'ACCOUNT_SUSPENDED', 'This account cannot be used.');
    }

    let created = false;
    try {
      created = await this.prisma.$transaction((tx) => this.provision(tx, actor, token, input, evidence));
    } catch (error) {
      // Two concurrent first calls: the loser retries once and finds the row.
      if ((error as { code?: string }).code !== 'P2002') throw error;
      const existing = await this.prisma.user.findUnique({ where: { id: actor.userId }, select: { id: true } });
      if (!existing) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONTACT_ALREADY_LINKED', 'This email or phone number already belongs to another account.');
      }
      created = await this.prisma.$transaction((tx) => this.provision(tx, actor, token, input, evidence));
    }

    const me = await this.get({ ...actor, provisioned: true, needsConsent: false });
    return { me, created };
  }

  private async provision(
    tx: PrismaTx,
    actor: AuthenticatedActor,
    token: VerifiedAccessToken,
    input: BootstrapMeInput,
    evidence: ConsentEvidence,
  ): Promise<boolean> {
    const now = new Date();
    const existing = await tx.user.findUnique({ where: { id: actor.userId }, select: { id: true, ageConfirmedAt: true } });
    let created = false;

    if (!existing) {
      const signupMethod = token.provider ? (SIGNUP_METHODS[token.provider] ?? null) : null;
      const firstTouch = input.attribution?.firstTouch ?? null;
      const lastTouch = input.attribution?.lastTouch ?? firstTouch;
      await tx.user.create({
        data: {
          id: actor.userId,
          authProvider: 'supabase',
          authSubjectId: actor.userId,
          // Only verified contacts are copied, so an unverified address cannot squat on a unique value.
          emailNormalized: actor.emailVerified ? actor.email : null,
          emailVerifiedAt: actor.emailVerified ? now : null,
          phoneE164: actor.phoneVerified ? actor.phone : null,
          phoneVerifiedAt: actor.phoneVerified ? now : null,
          name: input.name ?? null,
          locale: input.locale ?? 'en-IN',
          primaryIntent: input.primaryIntent ?? null,
          ageConfirmedAt: now,
          anonymousId: input.anonymousId ?? null,
          ...(firstTouch ? { firstTouch: firstTouch as Prisma.InputJsonValue } : {}),
          ...(lastTouch ? { lastTouch: lastTouch as Prisma.InputJsonValue } : {}),
          signupMethod,
          lastSeenAt: now,
          ...(token.provider
            ? { identities: { create: { provider: token.provider, providerSubjectId: actor.userId, lastSignInAt: now } } }
            : {}),
        },
      });
      const referralCode = await this.attributeSignupReferral(tx, actor.userId, input.attribution);
      await this.outbox.append(tx, {
        eventType: 'user.registered',
        aggregateId: actor.userId,
        payload: {
          userId: actor.userId,
          signupMethod,
          primaryIntent: input.primaryIntent ?? null,
          anonymousId: input.anonymousId ?? null,
          firstTouch,
          lastTouch,
          inviteCodeUsed: null,
          referralCode,
        },
      });
      created = true;
    } else if (!existing.ageConfirmedAt) {
      await tx.user.update({ where: { id: actor.userId }, data: { ageConfirmedAt: now } });
    }

    const status = await this.consents.requiredStatus(actor.userId, tx);
    const surface = input.surface;
    const toRecord: Array<{ purpose: ConsentPurpose; channel: 'email' | 'whatsapp' | 'sms' | null; noticeVersion: string }> = [];
    for (const required of status.requiredConsents) {
      if (required.acceptedVersion !== required.currentVersion) {
        toRecord.push({ purpose: required.purpose, channel: null, noticeVersion: required.currentVersion });
      }
    }
    if (created && input.marketing) {
      for (const channel of ['email', 'whatsapp', 'sms'] as const) {
        if (input.marketing[channel] === true) {
          toRecord.push({ purpose: 'hunchlabs_marketing', channel, noticeVersion: input.privacyVersion });
        }
      }
    }
    await this.consents.recordMany(
      tx,
      actor.userId,
      toRecord.map((consent) => ({ ...consent, action: 'GRANTED' as const, surface })),
      evidence,
    );
    return created;
  }

  /**
   * Sign-up referral (Plan 03 G9), new users only: the `ref` captured on the first landing touch,
   * else the last. An unknown, disabled, expired or self-referral code never fails sign-up, and a
   * savepoint keeps the bootstrap transaction usable even if attribution itself errors. Returns
   * the attributed code (for `user.registered`), else null.
   */
  private async attributeSignupReferral(tx: PrismaTx, userId: string, attribution: BootstrapMeInput['attribution']): Promise<string | null> {
    const code = attribution?.firstTouch?.referralCode ?? attribution?.lastTouch?.referralCode;
    if (!code) return null;
    await tx.$executeRaw`SAVEPOINT signup_referral`;
    try {
      const result = await this.referrals.attributeInTx(tx, { userId, code });
      await tx.$executeRaw`RELEASE SAVEPOINT signup_referral`;
      if (result.attributed) return code.trim().toUpperCase();
      this.logger.log(`Sign-up referral not attributed (${result.outcome})`);
    } catch (error) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT signup_referral`;
      this.logger.log(`Sign-up referral skipped after an error (${(error as { code?: string }).code ?? (error as Error).name})`);
    }
    return null;
  }

  async update(actor: AuthenticatedActor, input: UpdateMeInput): Promise<MeDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { primaryIntent: true } });
      await tx.user.update({
        where: { id: actor.userId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.locale !== undefined ? { locale: input.locale } : {}),
          ...(input.primaryIntent !== undefined ? { primaryIntent: input.primaryIntent } : {}),
        },
      });
      if (input.primaryIntent && input.primaryIntent !== before.primaryIntent) {
        await this.outbox.append(tx, {
          eventType: 'user.intent_set',
          aggregateId: actor.userId,
          payload: { userId: actor.userId, primaryIntent: input.primaryIntent },
        });
      }
    });
    return this.get(actor);
  }

  async getBuyerProfile(userId: string): Promise<BuyerProfileDto> {
    const profile = await this.prisma.buyerProfile.findUnique({ where: { userId } });
    return toBuyerProfile(profile);
  }

  async updateBuyerProfile(userId: string, input: UpdateBuyerProfileInput): Promise<BuyerProfileDto> {
    const profile = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.buyerProfile.findUnique({ where: { userId }, select: { userId: true } });
      const data = {
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.stateCode !== undefined ? { stateCode: input.stateCode } : {}),
        ...(input.interests !== undefined ? { interests: [...new Set(input.interests)] } : {}),
      };
      const saved = await tx.buyerProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
      if (!existing) {
        await this.outbox.append(tx, {
          eventType: 'user.profile_completed',
          aggregateId: userId,
          payload: { userId, kind: 'buyer_profile' },
        });
      }
      return saved;
    });
    return toBuyerProfile(profile);
  }
}

function toMeUser(user: UserRow): MeUserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.emailNormalized,
    emailVerified: user.emailVerifiedAt !== null,
    phone: user.phoneE164,
    phoneVerified: user.phoneVerifiedAt !== null,
    locale: user.locale,
    status: user.status,
    primaryIntent: user.primaryIntent,
    ageConfirmed: user.ageConfirmedAt !== null,
    sellerAccessGranted: user.sellerAccessGrantedAt !== null,
    createdAt: user.createdAt.toISOString(),
  };
}

function toBuyerProfile(
  profile: { city: string | null; stateCode: string | null; interests: Prisma.JsonValue; updatedAt: Date } | null,
): BuyerProfileDto {
  return {
    city: profile?.city ?? null,
    stateCode: profile?.stateCode ?? null,
    interests: Array.isArray(profile?.interests) ? (profile.interests as string[]) : [],
    updatedAt: profile?.updatedAt.toISOString() ?? null,
  };
}
