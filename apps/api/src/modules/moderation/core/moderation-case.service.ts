import { Injectable } from '@nestjs/common';
import type { Prisma } from '@hunchlabs/database';

import type { PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { addBusinessDays } from '../../sellers/shared/values';

export type ModerationSubject = 'SELLER_KYB' | 'PRODUCT' | 'BATCH_TERMS' | 'MEDIA';

/** Review SLAs in business days (Plan 02 §4.5: KYB, product and batch terms 2; media 1). */
export const MODERATION_SLA_BUSINESS_DAYS: Readonly<Record<ModerationSubject, number>> = {
  SELLER_KYB: 2,
  PRODUCT: 2,
  BATCH_TERMS: 2,
  MEDIA: 1,
};

export const MODERATION_POLICY_CODES: Readonly<Record<ModerationSubject, string>> = {
  SELLER_KYB: 'SELLER_KYB_V1',
  PRODUCT: 'LISTING_REVIEW_V1',
  BATCH_TERMS: 'BATCH_TERMS_REVIEW_V1',
  MEDIA: 'MEDIA_REVIEW_V1',
};

export const OPEN_CASE_STATUSES = ['OPEN', 'IN_REVIEW'] as const;

export interface OpenCaseInput {
  subjectType: ModerationSubject;
  subjectId: string;
  organisationId: string | null;
  subjectVersion?: number | null;
  checklist?: unknown;
  priority?: number;
  now?: Date;
}

/**
 * Moderation case bookkeeping shared by the seller, catalogue and batch modules (cases are
 * opened at submit time inside the submitting transaction). Decisions live in the admin module.
 */
@Injectable()
export class ModerationCaseService {
  /** Opens a case, or refreshes the existing open one for the same subject (one open case per subject). */
  async open(tx: PrismaTx, input: OpenCaseInput): Promise<{ id: string; slaDueAt: Date }> {
    const now = input.now ?? new Date();
    const slaDueAt = addBusinessDays(now, MODERATION_SLA_BUSINESS_DAYS[input.subjectType]);
    const existing = await tx.moderationCase.findFirst({
      where: { subjectType: input.subjectType, subjectId: input.subjectId, status: { in: [...OPEN_CASE_STATUSES] } },
      select: { id: true, slaDueAt: true },
    });
    if (existing) {
      await tx.moderationCase.update({
        where: { id: existing.id },
        data: {
          subjectVersion: input.subjectVersion ?? null,
          ...(input.checklist !== undefined ? { checklist: input.checklist as Prisma.InputJsonValue } : {}),
        },
      });
      return { id: existing.id, slaDueAt: existing.slaDueAt ?? slaDueAt };
    }
    const created = await tx.moderationCase.create({
      data: {
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        subjectVersion: input.subjectVersion ?? null,
        organisationId: input.organisationId,
        policyCode: MODERATION_POLICY_CODES[input.subjectType],
        status: 'OPEN',
        priority: input.priority ?? 0,
        slaDueAt,
        checklist: (input.checklist ?? {}) as Prisma.InputJsonValue,
      },
      select: { id: true, slaDueAt: true },
    });
    return { id: created.id, slaDueAt: created.slaDueAt ?? slaDueAt };
  }

  /** Closes open cases for a subject without a decision (seller withdrew, batch cancelled, …). */
  async closeOpen(tx: PrismaTx, subjectType: ModerationSubject, subjectId: string, now: Date = new Date()): Promise<number> {
    const result = await tx.moderationCase.updateMany({
      where: { subjectType, subjectId, status: { in: [...OPEN_CASE_STATUSES] } },
      data: { status: 'CLOSED', closedAt: now },
    });
    return result.count;
  }

  /** Latest decided case (for seller-visible notes). */
  async latestDecided(tx: PrismaTx, subjectType: ModerationSubject, subjectId: string) {
    return tx.moderationCase.findFirst({
      where: { subjectType, subjectId, decidedAt: { not: null } },
      orderBy: { decidedAt: 'desc' },
    });
  }

  async openCase(tx: PrismaTx, subjectType: ModerationSubject, subjectId: string) {
    return tx.moderationCase.findFirst({
      where: { subjectType, subjectId, status: { in: [...OPEN_CASE_STATUSES] } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
