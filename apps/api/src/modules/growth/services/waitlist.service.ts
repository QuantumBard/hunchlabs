import { Inject, Injectable } from '@nestjs/common';
import type {
  AdminWaitlistEntryDto,
  AdminWaitlistQuery,
  ConsentChannel,
  ConsentPurpose,
  JoinWaitlistInput,
  WaitlistJoinResultDto,
} from '@hunchlabs/contracts';
import { Prisma, type WaitlistEntry } from '@hunchlabs/database';

import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { decodeWaitlistCode, encodeWaitlistCode, isWaitlistCode, maskEmail, maskPhone } from '../codes';
import { GROWTH_CLOCK } from '../growth.tokens';
import { PublicFormProtection } from '../public-form/public-form-protection.service';
import { scoreWaitlistEntry } from '../waitlist-scoring';

export interface RequestMeta {
  ip: string | null;
  ipHash: string | null;
  userAgentHash: string | null;
  locale: string | null;
}

/** Plan 01 §15.7: 10 / 10 min per IP, 3 / day per contact. */
export const WAITLIST_LIMITS = {
  perIp: { limit: 10, windowSec: 600 },
  perContact: { limit: 3, windowSec: 86_400 },
} as const;

const SURFACE = 'waitlist';

type Db = PrismaService | PrismaTx;
type ReferrerRef = { kind: 'waitlist'; entryId: string; code: string } | { kind: 'referral'; code: string };

interface ConsentGrant {
  purpose: ConsentPurpose;
  channel: ConsentChannel;
}

/** Marketing opt-ins asked for, per channel (Plan 03 §10.4: separate, unticked). */
export function requestedMarketingChannels(input: JoinWaitlistInput): ConsentChannel[] {
  const channels: ConsentChannel[] = [];
  if (input.consentChannels) {
    if (input.consentChannels.email && input.email) channels.push('email');
    if (input.consentChannels.whatsapp && input.phone) channels.push('whatsapp');
    return channels;
  }
  if (input.marketingConsent) {
    if (input.email) channels.push('email');
    if (input.phone) channels.push('whatsapp');
  }
  return channels;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Platform waitlist (Plan 03 §7.3, G1). Sellers are scored and ranked for weekly invite cohorts;
 * buyers sign up for first-batch alerts (not ranked). The same response is returned for a new
 * and a repeated sign-up, and repeated sign-ups never change the stored entry.
 */
@Injectable()
export class WaitlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly protection: PublicFormProtection,
    @Inject(GROWTH_CLOCK) private readonly now: () => Date,
  ) {}

  async join(input: JoinWaitlistInput, meta: RequestMeta): Promise<WaitlistJoinResultDto> {
    await this.protection.check({
      action: 'waitlist',
      turnstileToken: input.turnstileToken,
      ip: meta.ip,
      contacts: [input.email, input.phone],
      ...WAITLIST_LIMITS,
    });

    let entry: WaitlistEntry;
    try {
      entry = await this.prisma.$transaction((tx) => this.upsertEntry(tx, input, meta));
    } catch (error) {
      // A concurrent sign-up with the same contact won the unique index: return that entry.
      if (!isUniqueViolation(error)) throw error;
      entry = await this.prisma.$transaction((tx) => this.upsertEntry(tx, input, meta));
    }
    return this.result(entry);
  }

  /** Position and share code for an entry, as shown on the confirmation screen. */
  async result(entry: WaitlistEntry, db: Db = this.prisma): Promise<WaitlistJoinResultDto> {
    const isSeller = entry.role === 'SELLER';
    const [position, waitingCount] = isSeller
      ? await Promise.all([this.positionOf(db, entry), db.waitlistEntry.count({ where: { role: 'SELLER', status: 'WAITING' } })])
      : [null, null];
    const referralCode = isSeller ? encodeWaitlistCode(entry.id) : null;
    return {
      role: entry.role,
      status: entry.status,
      position,
      waitingCount,
      referralCode,
      referralPath: referralCode ? `/waitlist?ref=${referralCode}` : null,
      asOf: this.now().toISOString(),
    };
  }

  /** 1-based rank among waiting sellers: higher score first, then earlier sign-up. */
  async positionOf(db: Db, entry: Pick<WaitlistEntry, 'id' | 'role' | 'status' | 'score' | 'createdAt'>): Promise<number | null> {
    if (entry.role !== 'SELLER' || entry.status !== 'WAITING' || entry.score === null) return null;
    const ahead = await db.waitlistEntry.count({
      where: {
        role: 'SELLER',
        status: 'WAITING',
        OR: [
          { score: { gt: entry.score } },
          { score: entry.score, createdAt: { lt: entry.createdAt } },
          { score: entry.score, createdAt: entry.createdAt, id: { lt: entry.id } },
        ],
      },
    });
    return ahead + 1;
  }

  private async upsertEntry(tx: PrismaTx, input: JoinWaitlistInput, meta: RequestMeta): Promise<WaitlistEntry> {
    const contactFilters: Prisma.WaitlistEntryWhereInput[] = [];
    if (input.email) contactFilters.push({ emailNormalized: input.email });
    if (input.phone) contactFilters.push({ phoneE164: input.phone });
    const marketing = requestedMarketingChannels(input).map((channel) => ({ purpose: 'hunchlabs_marketing' as const, channel }));

    const existing = await tx.waitlistEntry.findFirst({
      where: { role: input.role, OR: contactFilters },
      orderBy: { createdAt: 'asc' },
    });
    if (existing) {
      // Only new opt-ins are appended; the stored entry is never changed by an anonymous request.
      await this.recordConsents(tx, existing.id, marketing, input.noticeVersion, meta, { skipIfGranted: true });
      return existing;
    }

    const joinedAt = this.now();
    const referrer = await this.resolveReferrer(tx, input.referrerCode);
    const isSeller = input.role === 'SELLER';
    const entry = await tx.waitlistEntry.create({
      data: {
        role: input.role,
        emailNormalized: input.email ?? null,
        phoneE164: input.phone ?? null,
        name: input.name ?? null,
        brand: isSeller ? (input.brand ?? null) : null,
        categoryHint: input.categoryHint ?? null,
        city: input.city ?? null,
        audienceSizeBucket: isSeller ? (input.audienceSizeBucket ?? null) : null,
        plannedMonth: isSeller ? (input.plannedMonth ?? null) : null,
        instagramHandle: isSeller ? (input.instagramHandle ?? null) : null,
        source: input.attribution?.selfReportedSource ?? null,
        referrerCode: referrer?.code ?? null,
        anonymousId: input.anonymousId ?? null,
        attribution: input.attribution ? (input.attribution as Prisma.InputJsonValue) : Prisma.DbNull,
        score: isSeller
          ? scoreWaitlistEntry({
              audienceSizeBucket: input.audienceSizeBucket ?? null,
              plannedMonth: input.plannedMonth ?? null,
              categoryHint: input.categoryHint ?? null,
              brand: input.brand ?? null,
              instagramHandle: input.instagramHandle ?? null,
              referredCount: 0,
              joinedAt,
            })
          : null,
        createdAt: joinedAt,
      },
    });

    const grants: ConsentGrant[] = [{ purpose: 'privacy_notice', channel: 'web' }, ...marketing];
    await this.recordConsents(tx, entry.id, grants, input.noticeVersion, meta, { skipIfGranted: false });
    await this.outbox.append(tx, {
      eventType: 'waitlist.joined',
      aggregateId: entry.id,
      payload: { waitlistEntryId: entry.id, role: entry.role },
    });

    if (isSeller && referrer?.kind === 'waitlist') await this.rescore(tx, referrer.entryId);
    return entry;
  }

  /**
   * A referrer code is kept only when it points at something real: another seller's waitlist
   * share code, or an active user/organisation referral code (attributed at conversion).
   */
  private async resolveReferrer(tx: PrismaTx, raw: string | undefined): Promise<ReferrerRef | null> {
    if (!raw) return null;
    const code = raw.trim().toUpperCase();
    if (isWaitlistCode(code)) {
      const entryId = decodeWaitlistCode(code);
      if (!entryId) return null;
      const referrer = await tx.waitlistEntry.findUnique({ where: { id: entryId }, select: { id: true, role: true } });
      return referrer?.role === 'SELLER' ? { kind: 'waitlist', entryId: referrer.id, code } : null;
    }
    const referral = await tx.referralCode.findUnique({ where: { code }, select: { disabledAt: true } });
    return referral && !referral.disabledAt ? { kind: 'referral', code } : null;
  }

  /** Recomputes a seller's score after another maker joined with their share code. */
  async rescore(tx: PrismaTx, entryId: string): Promise<void> {
    const entry = await tx.waitlistEntry.findUnique({ where: { id: entryId } });
    if (!entry || entry.role !== 'SELLER') return;
    const referredCount = await tx.waitlistEntry.count({
      where: { role: 'SELLER', referrerCode: encodeWaitlistCode(entry.id), status: { not: 'REMOVED' } },
    });
    const score = scoreWaitlistEntry({
      audienceSizeBucket: entry.audienceSizeBucket,
      plannedMonth: entry.plannedMonth,
      categoryHint: entry.categoryHint,
      brand: entry.brand,
      instagramHandle: entry.instagramHandle,
      referredCount,
      joinedAt: entry.createdAt,
    });
    if (score !== entry.score) await tx.waitlistEntry.update({ where: { id: entry.id }, data: { score } });
  }

  private async recordConsents(
    tx: PrismaTx,
    entryId: string,
    grants: ConsentGrant[],
    noticeVersion: string,
    meta: RequestMeta,
    options: { skipIfGranted: boolean },
  ): Promise<void> {
    for (const grant of grants) {
      if (options.skipIfGranted) {
        const latest = await tx.consentRecord.findFirst({
          where: { subjectType: 'WAITLIST_ENTRY', subjectId: entryId, purpose: grant.purpose, channel: grant.channel },
          orderBy: { createdAt: 'desc' },
          select: { action: true },
        });
        if (latest?.action === 'GRANTED') continue;
      }
      const row = await tx.consentRecord.create({
        data: {
          userId: null,
          subjectType: 'WAITLIST_ENTRY',
          subjectId: entryId,
          purpose: grant.purpose,
          channel: grant.channel,
          action: 'GRANTED',
          noticeVersion,
          surface: SURFACE,
          // The contact is not confirmed yet: no automated marketing until it is (Plan 01 §15.7).
          evidence: { ipHash: meta.ipHash, userAgentHash: meta.userAgentHash, locale: meta.locale, contactConfirmed: false },
        },
        select: { id: true },
      });
      await this.outbox.append(tx, {
        eventType: 'consent.granted',
        aggregateId: row.id,
        payload: {
          subjectType: 'WAITLIST_ENTRY',
          subjectId: entryId,
          purpose: grant.purpose,
          channel: grant.channel,
          action: 'GRANTED',
          noticeVersion,
          surface: SURFACE,
        },
      });
    }
  }

  /** Staff list (masked contacts), ranked like the public position. */
  async list(query: AdminWaitlistQuery): Promise<AdminWaitlistEntryDto[]> {
    const entries = await this.prisma.waitlistEntry.findMany({
      where: { role: query.role, status: query.status },
      orderBy: [{ score: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }],
      take: query.limit,
    });
    if (entries.length === 0) return [];
    const codes = entries.filter((entry) => entry.role === 'SELLER').map((entry) => encodeWaitlistCode(entry.id));
    const [referred, consents] = await Promise.all([
      codes.length
        ? this.prisma.waitlistEntry.groupBy({
            by: ['referrerCode'],
            where: { referrerCode: { in: codes }, status: { not: 'REMOVED' } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      this.prisma.consentRecord.findMany({
        where: { subjectType: 'WAITLIST_ENTRY', subjectId: { in: entries.map((entry) => entry.id) }, purpose: 'hunchlabs_marketing' },
        orderBy: { createdAt: 'desc' },
        select: { subjectId: true, channel: true, action: true },
      }),
    ]);
    const referredBy = new Map(referred.map((row) => [row.referrerCode, row._count._all]));
    const latestConsent = new Map<string, string>();
    for (const row of consents) {
      const key = `${row.subjectId}|${row.channel}`;
      if (!latestConsent.has(key)) latestConsent.set(key, row.action);
    }
    const waitingRank = query.status === 'WAITING' && query.role === 'SELLER';
    return entries.map((entry, index) => ({
      id: entry.id,
      role: entry.role,
      status: entry.status,
      position: waitingRank ? index + 1 : null,
      score: entry.score,
      brand: entry.brand,
      categoryHint: entry.categoryHint,
      city: entry.city,
      audienceSizeBucket: (entry.audienceSizeBucket as AdminWaitlistEntryDto['audienceSizeBucket']) ?? null,
      plannedMonth: entry.plannedMonth,
      instagramHandle: entry.instagramHandle,
      source: entry.source,
      referredCount: entry.role === 'SELLER' ? (referredBy.get(encodeWaitlistCode(entry.id)) ?? 0) : 0,
      emailMasked: maskEmail(entry.emailNormalized),
      phoneMasked: maskPhone(entry.phoneE164),
      marketingConsent: {
        email: latestConsent.get(`${entry.id}|email`) === 'GRANTED',
        whatsapp: latestConsent.get(`${entry.id}|whatsapp`) === 'GRANTED',
      },
      inviteCodeId: entry.inviteCodeId,
      createdAt: entry.createdAt.toISOString(),
    }));
  }
}
