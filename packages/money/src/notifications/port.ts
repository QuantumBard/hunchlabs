import type { CommerceEventType } from '@hunchlabs/contracts';

import type { MoneyDb } from '../db.js';
import { claimOnce } from '../idempotency.js';
import { maskPhone } from '../util.js';

export type NotificationChannel = 'EMAIL' | 'SMS';

export interface NotificationMessage {
  channel: NotificationChannel;
  /** E.164 phone for SMS, address for email. */
  to: string;
  template: string;
  subject: string | null;
  body: string;
  /** Stable per (event, recipient, channel): a retried job never sends twice. */
  dedupeKey: string;
}

/** Email/SMS delivery port. Real adapters live outside this package; tests and local dev use the mock. */
export interface NotificationPort {
  send(message: NotificationMessage): Promise<{ providerMessageId: string }>;
}

export class MockNotificationAdapter implements NotificationPort {
  readonly sent: NotificationMessage[] = [];
  failNext = 0;

  async send(message: NotificationMessage): Promise<{ providerMessageId: string }> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error('mock notification failure');
    }
    this.sent.push(message);
    return { providerMessageId: `mock_msg_${this.sent.length}` };
  }
}

/** The refund promise is fixed by D-11 (Plan 02 §6.7). Do not paraphrase. */
export const REFUND_PROMISE_SENTENCE =
  "If the batch goal isn't met by {cutoff}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days.";

interface TemplateInput {
  preorderNumber: string;
  productTitle: string;
  amount: string;
  cutoff: string;
  extra: Record<string, string>;
}

interface Template {
  subject: (t: TemplateInput) => string;
  body: (t: TemplateInput) => string;
}

const inr = (minor: number | bigint): string => {
  const paise = BigInt(minor);
  const rupees = paise / 100n;
  const rest = (paise % 100n).toString().padStart(2, '0');
  return `₹${rupees.toLocaleString('en-IN')}.${rest}`;
};

/** Minimal buyer templates. Copy avoids investment language; the goal is "Batch goal". */
export const BUYER_TEMPLATES: Partial<Record<CommerceEventType, Template>> = {
  'preorder.confirmed': {
    subject: (t) => `Pre-order ${t.preorderNumber} confirmed`,
    body: (t) =>
      `Your pre-order ${t.preorderNumber} for ${t.productTitle} (${t.amount}) is confirmed. ${REFUND_PROMISE_SENTENCE.replace('{cutoff}', t.cutoff)}`,
  },
  'preorder.refund_initiated': {
    subject: (t) => `Refund started for ${t.preorderNumber}`,
    body: (t) => `We started a refund of ${t.amount} for pre-order ${t.preorderNumber} to your original payment method. Your bank usually credits it within 5–7 working days.`,
  },
  'preorder.refunded': {
    subject: (t) => `Refund processed for ${t.preorderNumber}`,
    body: (t) => `Your refund of ${t.amount} for pre-order ${t.preorderNumber} has been processed.${t.extra.arn ? ` Bank reference: ${t.extra.arn}.` : ''}`,
  },
  'preorder.refund_failed': {
    subject: (t) => `We are completing your refund for ${t.preorderNumber}`,
    body: (t) => `Your bank could not accept the refund for pre-order ${t.preorderNumber}. Our team will contact you to complete it.`,
  },
  'preorder.shipped': {
    subject: (t) => `Pre-order ${t.preorderNumber} has shipped`,
    body: (t) => `${t.productTitle} for pre-order ${t.preorderNumber} has shipped${t.extra.carrier ? ` with ${t.extra.carrier}` : ''}.`,
  },
  'preorder.delivered': {
    subject: (t) => `Pre-order ${t.preorderNumber} delivered`,
    body: (t) => `Pre-order ${t.preorderNumber} was delivered. If something is wrong, raise an issue from your order page.`,
  },
  'batch.cutoff_extended': {
    subject: (t) => `New cutoff for ${t.productTitle}`,
    body: (t) =>
      `The cutoff for ${t.productTitle} moved to ${t.extra.newCutoff ?? t.cutoff}. Your pre-order ${t.preorderNumber} continues unless you cancel; you can cancel for a full refund until the new cutoff.`,
  },
  'preorder.amendment_response_due': {
    subject: (t) => `Dispatch date changed for ${t.preorderNumber}`,
    body: (t) => `The maker has moved the dispatch date for ${t.productTitle}. Choose to continue or take a full refund by ${t.extra.dueAt ?? 'the date shown'} on your order page.`,
  },
};

export const BUYER_NOTIFIED_EVENTS = Object.keys(BUYER_TEMPLATES) as CommerceEventType[];

const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * Sends the buyer notifications for one outbox event (email when the buyer has one, SMS otherwise).
 * Dedupe goes through IdempotencyRecord, so worker retries never double-send.
 */
/** Batch-level events fanned out to every buyer with a counting pre-order in the batch. */
const BATCH_FANOUT_EVENTS: ReadonlySet<string> = new Set(['batch.cutoff_extended']);
const FANOUT_STATUSES = ['CONFIRMED', 'LOCKED'] as const;

export async function dispatchBuyerNotification(
  db: MoneyDb,
  port: NotificationPort,
  event: { id: string; eventType: string; payload: Record<string, unknown> },
  now = new Date(),
): Promise<{ sent: number; skipped: number }> {
  const template = BUYER_TEMPLATES[event.eventType as CommerceEventType];
  if (!template) return { sent: 0, skipped: 1 };
  if (BATCH_FANOUT_EVENTS.has(event.eventType)) {
    const batchId = typeof event.payload.batchId === 'string' ? event.payload.batchId : null;
    if (!batchId) return { sent: 0, skipped: 1 };
    const preorders = await db.preorder.findMany({ where: { batchId, status: { in: [...FANOUT_STATUSES] } }, select: { id: true }, orderBy: { createdAt: 'asc' } });
    const total = { sent: 0, skipped: 0 };
    for (const p of preorders) {
      const result = await notifyPreorder(db, port, event, template, p.id, `${event.id}:${p.id}`, now);
      total.sent += result.sent;
      total.skipped += result.skipped;
    }
    return total;
  }
  const preorderId = typeof event.payload.preorderId === 'string' ? event.payload.preorderId : null;
  if (!preorderId) return { sent: 0, skipped: 1 };
  return notifyPreorder(db, port, event, template, preorderId, event.id, now);
}

async function notifyPreorder(
  db: MoneyDb,
  port: NotificationPort,
  event: { id: string; eventType: string; payload: Record<string, unknown> },
  template: Template,
  preorderId: string,
  dedupeBase: string,
  now: Date,
): Promise<{ sent: number; skipped: number }> {
  const preorder = await db.preorder.findUnique({
    where: { id: preorderId },
    include: {
      buyer: { select: { phoneE164: true, emailNormalized: true } },
      batch: { select: { product: { select: { title: true } } } },
      termsVersion: { select: { cutoffAt: true } },
    },
  });
  if (!preorder) return { sent: 0, skipped: 1 };
  const amountMinor = typeof event.payload.amountMinor === 'number' ? event.payload.amountMinor : Number(preorder.totalMinor);
  const extra = Object.fromEntries(Object.entries(event.payload).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, String(v)]));
  if (typeof event.payload.newCutoffAt === 'string') extra.newCutoff = event.payload.newCutoffAt.slice(0, 10);
  const input: TemplateInput = {
    preorderNumber: preorder.number,
    productTitle: preorder.batch.product.title,
    amount: inr(amountMinor),
    cutoff: isoDate(preorder.termsVersion.cutoffAt),
    extra,
  };
  const channel: NotificationChannel = preorder.buyer.emailNormalized ? 'EMAIL' : 'SMS';
  const to = channel === 'EMAIL' ? preorder.buyer.emailNormalized : preorder.buyer.phoneE164;
  if (!to) return { sent: 0, skipped: 1 };
  const dedupeKey = `${dedupeBase}:${channel}`;
  const first = await db.$transaction((tx) => claimOnce(tx, { operation: 'notify:buyer', key: dedupeKey, now }));
  if (!first) return { sent: 0, skipped: 1 };
  try {
    await port.send({ channel, to, template: event.eventType, subject: channel === 'EMAIL' ? template.subject(input) : null, body: template.body(input), dedupeKey });
  } catch (error) {
    // Release the claim so the retried job sends it.
    await db.idempotencyRecord.deleteMany({ where: { operation: 'notify:buyer', key: dedupeKey } });
    throw new Error(`notification failed for ${maskPhone(preorder.buyer.phoneE164) ?? 'buyer'}: ${(error as Error).message}`);
  }
  return { sent: 1, skipped: 0 };
}
