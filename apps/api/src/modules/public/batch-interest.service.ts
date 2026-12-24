import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';
import type { InterestRegistrationDto, RegisterInterestInput, WithdrawInterestInput } from '@hunchlabs/contracts';
import type { BatchStatus } from '@hunchlabs/database';

import { notFound } from '../../common/errors/api.exception';
import { API_ENV } from '../../config/api-config.module';
import { OutboxService } from '../../infrastructure/platform/outbox.service';
import { PiiHasher } from '../../infrastructure/platform/pii-hasher.service';
import { PrismaService, type PrismaTx } from '../../infrastructure/prisma/prisma.service';
import { PublicFormProtection } from '../growth';
import type { RequestMeta } from '../growth/services/waitlist.service';
import { badRequest, conflict, isUniqueViolation } from '../sellers/shared/http';
import { FieldCipher } from '../sellers/shared/field-cipher';

/** Batch states that take "notify me" sign-ups; after these, register on the product instead. */
export const INTEREST_BATCH_STATUSES: readonly BatchStatus[] = ['SCHEDULED', 'LIVE', 'PAUSED', 'CLOSING'];
export const INTEREST_LIMITS = {
  perIp: { limit: 20, windowSec: 600 },
  perContact: { limit: 5, windowSec: 86_400 },
  perUser: { limit: 30, windowSec: 3_600 },
} as const;
const SURFACE = 'batch_interest';
const PURPOSE = 'hunchlabs_marketing';

export interface InterestViewer {
  userId: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
}

interface InterestTarget {
  batchId: string | null;
  productId: string;
  organisationId: string;
}

type Channel = RegisterInterestInput['channel'];

/**
 * Plan 03 G5 "notify me" (Plan 02 §11.5). Interest never counts toward progress and is never
 * shown as a pre-order. Contacts are stored only as a keyed hash (`contactRef`) on the
 * interest row; the notification copy of the contact lives with the consent record, encrypted
 * (`evidence.contactEnc`, AES-256-GCM, AAD `interest-contact:<consentRecordId>`).
 */
@Injectable()
export class BatchInterestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly hasher: PiiHasher,
    private readonly cipher: FieldCipher,
    private readonly protection: PublicFormProtection,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  async register(
    target: { batchId: string } | { productId: string },
    input: RegisterInterestInput,
    viewer: InterestViewer | null,
    meta: RequestMeta,
  ): Promise<InterestRegistrationDto> {
    const resolved = await this.resolveTarget(target, true);
    const contact = contactFor(input.channel, input, viewer);
    await this.protect(input.turnstileToken, contact, viewer, meta);
    const channel = input.channel.toLowerCase();
    const contactRef = this.contactRef(input.channel, contact);
    const result: InterestRegistrationDto = { registered: true, batchId: resolved.batchId, productId: resolved.productId };

    const existing = await this.prisma.batchInterest.findFirst({
      where: {
        ...scope(resolved),
        cancelledAt: null,
        channel,
        OR: [{ contactRef }, ...(viewer ? [{ userId: viewer.userId }] : [])],
      },
      select: { id: true },
    });
    if (existing) return result;

    try {
      await this.prisma.$transaction(async (tx) => {
        const interestId = randomUUID();
        const consentRecordId = randomUUID();
        const verifiedContact = Boolean(
          viewer && (input.channel === 'EMAIL' ? viewer.emailVerified && viewer.email === contact : viewer.phoneVerified && viewer.phone === contact),
        );
        await tx.consentRecord.create({
          data: {
            id: consentRecordId,
            userId: viewer?.userId ?? null,
            subjectType: 'INTEREST',
            subjectId: interestId,
            purpose: PURPOSE,
            channel,
            action: 'GRANTED',
            noticeVersion: this.env.CURRENT_PRIVACY_VERSION,
            surface: SURFACE,
            evidence: {
              ipHash: meta.ipHash,
              userAgentHash: meta.userAgentHash,
              locale: meta.locale,
              contactConfirmed: verifiedContact,
              contactEnc: Buffer.from(this.cipher.encrypt(contact, `interest-contact:${consentRecordId}`)).toString('base64'),
            },
          },
        });
        await tx.batchInterest.create({
          data: {
            id: interestId,
            batchId: resolved.batchId,
            productId: resolved.productId,
            organisationId: resolved.organisationId,
            userId: viewer?.userId ?? null,
            contactRef,
            channel,
            consentRecordId,
          },
        });
        await this.consentEvent(tx, 'consent.granted', consentRecordId, interestId, channel);
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error; // concurrent duplicate: already registered
    }
    return result;
  }

  /** Always succeeds (204) so callers cannot probe whether a contact is listed. */
  async withdraw(
    target: { batchId: string } | { productId: string },
    input: WithdrawInterestInput,
    viewer: InterestViewer | null,
    meta: RequestMeta,
  ): Promise<void> {
    const resolved = await this.resolveTarget(target, false);
    const contact = input.email?.trim().toLowerCase() ?? input.phoneE164 ?? null;
    if (!contact && !viewer) throw badRequest('Add the email address or phone number you registered.');
    await this.protect(input.turnstileToken, contact, viewer, meta);
    const refs = contact
      ? input.email
        ? [this.contactRef('EMAIL', contact)]
        : [this.contactRef('SMS', contact), this.contactRef('WHATSAPP', contact)]
      : [];
    const matches = await this.prisma.batchInterest.findMany({
      where: {
        ...scope(resolved),
        cancelledAt: null,
        OR: [...(refs.length > 0 ? [{ contactRef: { in: refs } }] : []), ...(viewer && !contact ? [{ userId: viewer.userId }] : [])],
      },
    });
    if (matches.length === 0) return;
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      for (const interest of matches) {
        const cancelled = await tx.batchInterest.updateMany({ where: { id: interest.id, cancelledAt: null }, data: { cancelledAt: now } });
        if (cancelled.count === 0) continue;
        const consent = await tx.consentRecord.create({
          data: {
            userId: viewer?.userId ?? interest.userId,
            subjectType: 'INTEREST',
            subjectId: interest.id,
            purpose: PURPOSE,
            channel: interest.channel,
            action: 'WITHDRAWN',
            noticeVersion: this.env.CURRENT_PRIVACY_VERSION,
            surface: SURFACE,
            evidence: { ipHash: meta.ipHash, userAgentHash: meta.userAgentHash, locale: meta.locale },
          },
          select: { id: true },
        });
        await this.consentEvent(tx, 'consent.withdrawn', consent.id, interest.id, interest.channel);
      }
    });
  }

  private async resolveTarget(target: { batchId: string } | { productId: string }, forRegistration: boolean): Promise<InterestTarget> {
    if ('batchId' in target) {
      const batch = await this.prisma.batch.findUnique({
        where: { id: target.batchId },
        select: { id: true, productId: true, organisationId: true, status: true, publishedAt: true, product: { select: { organisation: { select: { status: true } } } } },
      });
      if (!batch?.publishedAt || batch.product.organisation.status !== 'ACTIVE') throw notFound('Batch not found.');
      if (forRegistration && !INTEREST_BATCH_STATUSES.includes(batch.status)) {
        throw conflict('This batch is closed. Ask to be notified about the next batch instead.', { reason: 'USE_PRODUCT_INTEREST', productId: batch.productId }, 'BATCH_CLOSED');
      }
      return { batchId: batch.id, productId: batch.productId, organisationId: batch.organisationId };
    }
    const product = await this.prisma.product.findUnique({
      where: { id: target.productId },
      select: { id: true, organisationId: true, status: true, approvedAt: true, organisation: { select: { status: true } } },
    });
    if (!product || product.organisation.status !== 'ACTIVE' || !product.approvedAt || product.status === 'ARCHIVED' || product.status === 'REJECTED') {
      throw notFound('Product not found.');
    }
    return { batchId: null, productId: product.id, organisationId: product.organisationId };
  }

  private async protect(turnstileToken: string | undefined, contact: string | null, viewer: InterestViewer | null, meta: RequestMeta): Promise<void> {
    if (viewer) {
      await this.protection.throttleSubject(SURFACE, viewer.userId, INTEREST_LIMITS.perUser.limit, INTEREST_LIMITS.perUser.windowSec);
      return;
    }
    await this.protection.check({
      action: SURFACE,
      turnstileToken: turnstileToken ?? '',
      ip: meta.ip,
      contacts: [contact],
      perIp: INTEREST_LIMITS.perIp,
      perContact: INTEREST_LIMITS.perContact,
    });
  }

  private contactRef(channel: Channel, contact: string): string {
    return this.hasher.hash(`interest:${channel.toLowerCase()}:${contact}`);
  }

  private async consentEvent(tx: PrismaTx, eventType: 'consent.granted' | 'consent.withdrawn', consentId: string, interestId: string, channel: string) {
    await this.outbox.append(tx, {
      eventType,
      aggregateId: consentId,
      payload: {
        subjectType: 'INTEREST',
        subjectId: interestId,
        purpose: PURPOSE,
        channel: channel as 'email' | 'sms' | 'whatsapp',
        action: eventType === 'consent.granted' ? 'GRANTED' : 'WITHDRAWN',
        noticeVersion: this.env.CURRENT_PRIVACY_VERSION,
        surface: SURFACE,
      },
    });
  }
}

function contactFor(channel: Channel, input: RegisterInterestInput, viewer: InterestViewer | null): string {
  if (channel === 'EMAIL') {
    const email = input.email?.trim().toLowerCase() ?? (viewer?.emailVerified ? viewer.email?.toLowerCase() : null);
    if (!email) throw badRequest('Add an email address to be notified.', { fieldErrors: { email: ['Required'] } });
    return email;
  }
  const phone = input.phoneE164 ?? (viewer?.phoneVerified ? viewer.phone : null);
  if (!phone) throw badRequest('Add a mobile number to be notified.', { fieldErrors: { phoneE164: ['Required'] } });
  return phone;
}

function scope(target: InterestTarget) {
  return target.batchId ? { batchId: target.batchId } : { productId: target.productId, batchId: null };
}
