import { Inject, Injectable } from '@nestjs/common';
import type { UserRiskProfile, UserRiskProfileReader } from '@hunchlabs/application';

import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import type { AuthFactsSource } from '../auth-facts/auth-facts';
import { AUTH_SNAPSHOT_READER } from '../identity.tokens';
import { SMS_SEND_LOG, type SmsSendLog } from '../sms/sms-send-log';

const DAY_MS = 86_400_000;

/**
 * `UserRiskProfileReader` for the commerce risk engine (Plan 01 §15.1 A1-11). Hashes only; no raw
 * contacts leave this class. Session IP hashes need Supabase's `auth` schema
 * (`identity_private.user_session_ips`; empty elsewhere); OTP SMS sends come from the Send SMS hook log.
 */
@Injectable()
export class PrismaUserRiskProfileReader implements UserRiskProfileReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PiiHasher,
    @Inject(AUTH_SNAPSHOT_READER) private readonly facts: AuthFactsSource,
    @Inject(SMS_SEND_LOG) private readonly smsLog: SmsSendLog,
  ) {}

  async get(userId: string): Promise<UserRiskProfile | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        createdAt: true,
        signupMethod: true,
        phoneE164: true,
        phoneVerifiedAt: true,
        emailNormalized: true,
        emailVerifiedAt: true,
        name: true,
        _count: { select: { identities: true } },
      },
    });
    if (!user) return null;

    const since = new Date(Date.now() - 30 * DAY_MS);
    const [phoneChanges, ipHashes, otpSmsSendsLast24h] = await Promise.all([
      this.prisma.outboxEvent.count({
        where: { aggregateType: 'User', aggregateId: userId, eventType: 'user.contact_changed', occurredAt: { gte: since }, payload: { path: ['field'], equals: 'phone' } },
      }),
      this.sessionIpHashes(userId, since),
      this.smsLog.countSentForUser(userId, new Date(Date.now() - DAY_MS)),
    ]);
    const snapshot = await this.facts.snapshotByUserId(userId);

    return {
      userId: user.id,
      accountCreatedAt: user.createdAt,
      accountAgeDays: Math.floor((Date.now() - user.createdAt.getTime()) / DAY_MS),
      signupMethod: user.signupMethod,
      phoneVerifiedAt: user.phoneVerifiedAt,
      emailVerifiedAt: user.emailVerifiedAt,
      phoneHash: this.hasher.hashOptional(user.phoneE164),
      emailDomain: user.emailNormalized?.split('@')[1] ?? null,
      nameHash: this.hasher.hashOptional(user.name),
      otpSmsSendsLast24h,
      distinctSessionIpHashes30d: ipHashes,
      deviceIdHashes: [],
      mfaEnrolled: snapshot?.hasVerifiedTotp ?? false,
      identitiesCount: user._count.identities,
      phoneChangedLast30d: phoneChanges > 0,
    };
  }

  async isOrgMember(userId: string, organisationId: string): Promise<boolean> {
    const [membership, invitation] = await Promise.all([
      this.prisma.membership.findFirst({ where: { userId, organisationId, status: 'ACTIVE' }, select: { id: true } }),
      this.prisma.user
        .findUnique({ where: { id: userId }, select: { emailNormalized: true } })
        .then((user) =>
          user?.emailNormalized
            ? this.prisma.invitation.findFirst({
                where: { organisationId, emailNormalized: user.emailNormalized, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
                select: { id: true },
              })
            : null,
        ),
    ]);
    return Boolean(membership ?? invitation);
  }

  private async sessionIpHashes(userId: string, since: Date): Promise<string[]> {
    if (this.facts.kind !== 'supabase_db') return [];
    const rows = await this.prisma.$queryRaw<Array<{ ip_hash: string }>>`
      SELECT ip_hash FROM identity_private.user_session_ips(${userId}::uuid, ${since}, ${this.hasher.hash('session-ip-salt')})`;
    return rows.map((row) => row.ip_hash);
  }
}
