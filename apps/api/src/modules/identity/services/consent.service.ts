import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';
import {
  type ConsentChannel,
  type ConsentListDto,
  type ConsentPurpose,
  type RecordConsentInput,
  REQUIRED_SIGNUP_CONSENTS,
  type RequiredSignupConsent,
} from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import { ApiException } from '../../../common/errors/api.exception';
import { API_ENV } from '../../../config/api-config.module';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';

export interface ConsentEvidence {
  ipHash: string | null;
  userAgentHash: string | null;
  locale?: string | null;
}

export interface RequiredConsentStatus {
  needsConsent: boolean;
  requiredConsents: Array<{ purpose: RequiredSignupConsent; currentVersion: string; acceptedVersion: string | null }>;
}

interface NewConsent {
  purpose: ConsentPurpose;
  channel: ConsentChannel | null;
  action: 'GRANTED' | 'WITHDRAWN';
  noticeVersion: string;
  surface: string;
}

/**
 * Append-only consent ledger (Plan 01 §8.2, Plan 03 G6). Grants and withdrawals are separate
 * rows; the current state is the latest row per subject × purpose × channel.
 */
@Injectable()
export class ConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  currentVersions(): Record<RequiredSignupConsent, string> {
    return { terms_of_service: this.env.CURRENT_TERMS_VERSION, privacy_notice: this.env.CURRENT_PRIVACY_VERSION };
  }

  async requiredStatus(userId: string, db: PrismaService | PrismaTx = this.prisma): Promise<RequiredConsentStatus> {
    const rows = await db.consentRecord.findMany({
      where: { subjectType: 'USER', subjectId: userId, purpose: { in: [...REQUIRED_SIGNUP_CONSENTS] } },
      orderBy: { createdAt: 'desc' },
      select: { purpose: true, action: true, noticeVersion: true },
    });
    const versions = this.currentVersions();
    const requiredConsents = REQUIRED_SIGNUP_CONSENTS.map((purpose) => {
      const latest = rows.find((row) => row.purpose === purpose);
      return {
        purpose,
        currentVersion: versions[purpose],
        acceptedVersion: latest && latest.action === 'GRANTED' ? latest.noticeVersion : null,
      };
    });
    return {
      needsConsent: requiredConsents.some((consent) => consent.acceptedVersion !== consent.currentVersion),
      requiredConsents,
    };
  }

  /** Inserts consent rows and their outbox events inside the caller's transaction. */
  async recordMany(tx: PrismaTx, userId: string, consents: NewConsent[], evidence: ConsentEvidence): Promise<void> {
    for (const consent of consents) {
      const row = await tx.consentRecord.create({
        data: {
          userId,
          subjectType: 'USER',
          subjectId: userId,
          purpose: consent.purpose,
          channel: consent.channel,
          action: consent.action,
          noticeVersion: consent.noticeVersion,
          surface: consent.surface,
          evidence: { ...evidence } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      await this.outbox.append(tx, {
        eventType: consent.action === 'GRANTED' ? 'consent.granted' : 'consent.withdrawn',
        aggregateId: row.id,
        payload: {
          subjectType: 'USER',
          subjectId: userId,
          purpose: consent.purpose,
          channel: consent.channel,
          action: consent.action,
          noticeVersion: consent.noticeVersion,
          surface: consent.surface,
        },
      });
    }
  }

  /** `POST /v1/me/consents` */
  async record(userId: string, input: RecordConsentInput, evidence: ConsentEvidence): Promise<ConsentListDto> {
    const required = (REQUIRED_SIGNUP_CONSENTS as readonly string[]).includes(input.purpose);
    if (required && input.action === 'WITHDRAWN') {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'SEMANTIC_VALIDATION_ERROR',
        'Terms and the privacy notice cannot be withdrawn while the account exists. Request account deletion instead.',
      );
    }
    if (required) {
      const current = this.currentVersions()[input.purpose as RequiredSignupConsent];
      if (input.noticeVersion !== current) {
        throw new ApiException(HttpStatus.CONFLICT, 'CONSENT_VERSION_MISMATCH', 'A newer version of this document is in force.', {
          purpose: input.purpose,
          currentVersion: current,
        });
      }
    }
    await this.prisma.$transaction((tx) =>
      this.recordMany(
        tx,
        userId,
        [{ purpose: input.purpose, channel: input.channel ?? null, action: input.action, noticeVersion: input.noticeVersion, surface: input.surface }],
        evidence,
      ),
    );
    return this.list(userId);
  }

  /** `GET /v1/me/consents` */
  async list(userId: string): Promise<ConsentListDto> {
    const rows = await this.prisma.consentRecord.findMany({
      where: { subjectType: 'USER', subjectId: userId },
      orderBy: { createdAt: 'desc' },
      select: { purpose: true, channel: true, action: true, noticeVersion: true, surface: true, createdAt: true },
    });
    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const key = `${row.purpose}|${row.channel ?? ''}`;
      if (!latest.has(key)) latest.set(key, row);
    }
    const versions = this.currentVersions();
    return {
      consents: [...latest.values()].map((row) => ({
        purpose: row.purpose as ConsentPurpose,
        channel: (row.channel as ConsentChannel | null) ?? null,
        granted: row.action === 'GRANTED',
        noticeVersion: row.noticeVersion,
        surface: row.surface,
        updatedAt: row.createdAt.toISOString(),
      })),
      currentVersions: { termsOfService: versions.terms_of_service, privacyNotice: versions.privacy_notice },
    };
  }
}
