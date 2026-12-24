import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  AdminCreateInviteCodesInput,
  AdminInviteCodeListQuery,
  AdminInviteWaitlistCohortInput,
  InviteCodeDto,
  RedeemInviteCodeResultDto,
  WaitlistCohortInviteResultDto,
} from '@hunchlabs/contracts';
import { type InviteCode, Prisma } from '@hunchlabs/database';

import { ApiException, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { generateInviteCode, isWaitlistCode } from '../codes';
import { GROWTH_CLOCK } from '../growth.tokens';
import { PublicFormProtection } from '../public-form/public-form-protection.service';
import { ReferralService } from './referral.service';

const DAY_MS = 86_400_000;
/** Redemption attempts per user (codes carry 50 random bits; this only slows guessing further). */
export const REDEEM_LIMIT = { limit: 10, windowSec: 3_600 } as const;

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function toInviteCodeDto(code: InviteCode): InviteCodeDto {
  return {
    id: code.id,
    code: code.code,
    role: code.role,
    cohort: code.cohort,
    maxUses: code.maxUses,
    uses: code.uses,
    expiresAt: code.expiresAt?.toISOString() ?? null,
    disabledAt: code.disabledAt?.toISOString() ?? null,
    createdAt: code.createdAt.toISOString(),
  };
}

export interface StaffContext {
  actorId: string;
  requestId: string;
}

/**
 * Invite codes and cohort invites (Plan 03 §7.3, G1; Plan 01 X-1). Redeeming a SELLER code
 * grants `users.seller_access_granted_at`, which organisation creation requires while
 * `seller_invite_only` is on.
 */
@Injectable()
export class InviteCodeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly referrals: ReferralService,
    private readonly protection: PublicFormProtection,
    @Inject(GROWTH_CLOCK) private readonly now: () => Date,
  ) {}

  private async createCode(
    tx: PrismaTx,
    data: { role: InviteCode['role']; cohort: string; maxUses: number; expiresAt: Date; createdById: string },
  ): Promise<InviteCode> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateInviteCode();
      // A collision is ~2^-50 per code; check first so the transaction never aborts on it.
      const taken = await tx.inviteCode.findUnique({ where: { code }, select: { id: true } });
      if (!taken) return tx.inviteCode.create({ data: { ...data, code } });
    }
    throw new Error('Could not allocate an invite code');
  }

  /** `POST /v1/admin/invite-codes`: free-standing codes for a partner or incubator cohort. */
  async create(input: AdminCreateInviteCodesInput, staff: StaffContext): Promise<InviteCodeDto[]> {
    const expiresAt = new Date(this.now().getTime() + input.expiresInDays * DAY_MS);
    const codes = await this.prisma.$transaction(async (tx) => {
      const created: InviteCode[] = [];
      for (let i = 0; i < input.count; i += 1) {
        created.push(
          await this.createCode(tx, { role: input.role, cohort: input.cohort, maxUses: input.maxUses, expiresAt, createdById: staff.actorId }),
        );
      }
      await this.audit.record(tx, {
        actorId: staff.actorId,
        organisationId: null,
        action: 'growth.invite_codes_created',
        resourceType: 'InviteCode',
        resourceId: created[0]!.id,
        requestId: staff.requestId,
        metadata: { role: input.role, cohort: input.cohort, count: input.count, maxUses: input.maxUses },
      });
      return created;
    });
    return codes.map(toInviteCodeDto);
  }

  async list(query: AdminInviteCodeListQuery): Promise<InviteCodeDto[]> {
    const codes = await this.prisma.inviteCode.findMany({
      where: query.cohort ? { cohort: query.cohort } : {},
      orderBy: { createdAt: 'desc' },
      take: query.limit,
    });
    return codes.map(toInviteCodeDto);
  }

  async disable(inviteCodeId: string, staff: StaffContext): Promise<InviteCodeDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.inviteCode.findUnique({ where: { id: inviteCodeId } });
      if (!existing) throw notFound('This invite code was not found.');
      const code = existing.disabledAt
        ? existing
        : await tx.inviteCode.update({ where: { id: inviteCodeId }, data: { disabledAt: this.now() } });
      await this.audit.record(tx, {
        actorId: staff.actorId,
        organisationId: null,
        action: 'growth.invite_code_disabled',
        resourceType: 'InviteCode',
        resourceId: inviteCodeId,
        requestId: staff.requestId,
      });
      return toInviteCodeDto(code);
    });
  }

  /**
   * `POST /v1/admin/waitlist/invitations`: invites the top `limit` waiting entries by score,
   * each with its own single-use code, and emits `waitlist.invited` (the worker delivers it).
   */
  async inviteCohort(input: AdminInviteWaitlistCohortInput, staff: StaffContext): Promise<WaitlistCohortInviteResultDto> {
    const expiresAt = new Date(this.now().getTime() + input.expiresInDays * DAY_MS);
    return this.prisma.$transaction(async (tx) => {
      const candidates = await tx.waitlistEntry.findMany({
        where: { role: input.role, status: 'WAITING' },
        orderBy: [{ score: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }],
        take: input.limit,
        select: { id: true },
      });
      const invited: WaitlistCohortInviteResultDto['invited'] = [];
      for (const candidate of candidates) {
        // Claim first so a concurrent cohort run cannot invite the same entry twice.
        const claimed = await tx.waitlistEntry.updateMany({ where: { id: candidate.id, status: 'WAITING' }, data: { status: 'INVITED' } });
        if (claimed.count === 0) continue;
        const code = await this.createCode(tx, { role: input.role, cohort: input.cohort, maxUses: 1, expiresAt, createdById: staff.actorId });
        await tx.waitlistEntry.update({ where: { id: candidate.id }, data: { inviteCodeId: code.id } });
        await this.outbox.append(tx, {
          eventType: 'waitlist.invited',
          aggregateId: candidate.id,
          payload: { waitlistEntryId: candidate.id, role: input.role, inviteCodeId: code.id },
        });
        invited.push({ waitlistEntryId: candidate.id, inviteCodeId: code.id, code: code.code });
      }
      if (invited.length > 0) {
        await this.audit.record(tx, {
          actorId: staff.actorId,
          organisationId: null,
          action: 'growth.waitlist_cohort_invited',
          resourceType: 'WaitlistEntry',
          resourceId: invited[0]!.waitlistEntryId,
          requestId: staff.requestId,
          metadata: { role: input.role, cohort: input.cohort, invited: invited.length },
        });
      }
      return { cohort: input.cohort, invited };
    });
  }

  /** `POST /v1/invite-codes/redeem` for the signed-in (provisioned) user. */
  async redeem(userId: string, rawCode: string, requestId: string): Promise<RedeemInviteCodeResultDto> {
    await this.protection.throttleSubject('invite_redeem', userId, REDEEM_LIMIT.limit, REDEEM_LIMIT.windowSec);
    try {
      return await this.prisma.$transaction((tx) => this.redeemInTx(tx, userId, rawCode, requestId));
    } catch (error) {
      if (isUniqueViolation(error)) return this.prisma.$transaction((tx) => this.redeemInTx(tx, userId, rawCode, requestId));
      throw error;
    }
  }

  /** Redemption inside the caller's transaction (e.g. sign-up bootstrap). */
  async redeemInTx(tx: PrismaTx, userId: string, rawCode: string, requestId: string): Promise<RedeemInviteCodeResultDto> {
    const code = rawCode.trim().toUpperCase();
    const invite = await tx.inviteCode.findUnique({ where: { code } });
    if (!invite || invite.disabledAt) throw notFound("This invite code isn't valid.");

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { sellerAccessGrantedAt: true, emailNormalized: true, phoneE164: true },
    });
    if (!user) throw notFound("This invite code isn't valid.");

    const alreadyConverted = await tx.waitlistEntry.findFirst({
      where: { inviteCodeId: invite.id, convertedUserId: userId },
      select: { id: true },
    });
    if (alreadyConverted || (invite.role === 'SELLER' && user.sellerAccessGrantedAt)) {
      return { role: invite.role, cohort: invite.cohort, sellerAccessGranted: user.sellerAccessGrantedAt !== null, alreadyRedeemed: true };
    }

    const now = this.now();
    if (invite.expiresAt && invite.expiresAt <= now) {
      throw new ApiException(HttpStatus.GONE, 'INVITE_EXPIRED', 'This invite code has expired. Ask us for a new one.');
    }
    const claimed = await tx.inviteCode.updateMany({
      where: { id: invite.id, disabledAt: null, uses: { lt: invite.maxUses } },
      data: { uses: { increment: 1 } },
    });
    if (claimed.count === 0) {
      throw new ApiException(HttpStatus.GONE, 'INVITE_EXPIRED', 'This invite code has already been used.');
    }

    let sellerAccessGranted = user.sellerAccessGrantedAt !== null;
    if (invite.role === 'SELLER' && !sellerAccessGranted) {
      await tx.user.update({ where: { id: userId }, data: { sellerAccessGrantedAt: now } });
      sellerAccessGranted = true;
    }

    const entry = await this.matchWaitlistEntry(tx, invite, user);
    if (entry) {
      await tx.waitlistEntry.update({ where: { id: entry.id }, data: { status: 'CONVERTED', convertedUserId: userId } });
      // A referral code captured on the waitlist is attributed now that the maker has an account.
      if (entry.referrerCode && !isWaitlistCode(entry.referrerCode)) {
        await this.referrals.attributeInTx(tx, { userId, code: entry.referrerCode });
      }
    }

    await this.outbox.append(tx, {
      eventType: 'invite_code.redeemed',
      aggregateId: invite.id,
      payload: { inviteCodeId: invite.id, userId, role: invite.role },
    });
    await this.audit.record(tx, {
      actorId: userId,
      organisationId: null,
      action: 'growth.invite_code_redeemed',
      resourceType: 'InviteCode',
      resourceId: invite.id,
      requestId,
      metadata: { role: invite.role, cohort: invite.cohort, waitlistEntryId: entry?.id ?? null },
    });
    return { role: invite.role, cohort: invite.cohort, sellerAccessGranted, alreadyRedeemed: false };
  }

  /** The invited entry: same contact first; a single-use code may be redeemed from another contact. */
  private async matchWaitlistEntry(
    tx: PrismaTx,
    invite: InviteCode,
    user: { emailNormalized: string | null; phoneE164: string | null },
  ): Promise<{ id: string; referrerCode: string | null } | null> {
    const contacts: Prisma.WaitlistEntryWhereInput[] = [];
    if (user.emailNormalized) contacts.push({ emailNormalized: user.emailNormalized });
    if (user.phoneE164) contacts.push({ phoneE164: user.phoneE164 });
    const select = { id: true, referrerCode: true } as const;
    if (contacts.length > 0) {
      const byContact = await tx.waitlistEntry.findFirst({ where: { inviteCodeId: invite.id, status: 'INVITED', OR: contacts }, select });
      if (byContact) return byContact;
    }
    if (invite.maxUses !== 1) return null;
    return tx.waitlistEntry.findFirst({ where: { inviteCodeId: invite.id, status: 'INVITED' }, select });
  }
}
