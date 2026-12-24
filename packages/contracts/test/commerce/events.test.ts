import { describe, expect, it } from 'vitest';
import {
  COMMERCE_EVENT_AGGREGATE,
  COMMERCE_EVENT_PAYLOAD_SCHEMAS,
  COMMERCE_EVENT_TYPES,
  commerceEventTypeSchema,
  isCommerceEventType,
  parseCommerceEventPayload,
  safeParseCommerceEventPayload,
  type CommerceEventType,
} from '../../src/commerce.js';
import { ID, NOW } from './fixtures.js';

/** A minimal valid payload for every commerce event (Plan 02 §14.2). */
const samples: Record<CommerceEventType, Record<string, unknown>> = {
  'seller.organisation_created': { organisationId: ID.a, legalEntityType: 'LLP', primaryCategoryId: ID.b },
  'seller.kyb_submitted': { organisationId: ID.a },
  'seller.verified': { organisationId: ID.a },
  'seller.verification_changes_requested': { organisationId: ID.a },
  'seller.suspended': { organisationId: ID.a },
  'seller.payout_account_verified': { organisationId: ID.a },
  'product.submitted': { productId: ID.b, organisationId: ID.a },
  'product.approved': { productId: ID.b, organisationId: ID.a },
  'product.rejected': { productId: ID.b, organisationId: ID.a },
  'batch.submitted': { batchId: ID.c },
  'batch.approved': { batchId: ID.c },
  'batch.changes_requested': { batchId: ID.c },
  'batch.rejected': { batchId: ID.c },
  'batch.published': {
    batchId: ID.c,
    productId: ID.b,
    opensAt: NOW,
    cutoffAt: NOW,
    targetCapitalMinor: 24_500_000,
    publicCode: 'Ab3dE7gH',
  },
  'batch.opened': { batchId: ID.c },
  'batch.progress_milestone': { batchId: ID.c, pct: 50, committedCapitalMinor: 12_250_000 },
  'batch.threshold_reached': { batchId: ID.c },
  'batch.cutoff_approaching': { batchId: ID.c, cutoffAt: NOW, pct: 82 },
  'batch.close_scheduled': { batchId: ID.c, closeAt: NOW },
  'batch.cutoff_extended': { batchId: ID.c, amendmentId: ID.d, previousCutoffAt: NOW, newCutoffAt: NOW },
  'batch.funded': { batchId: ID.c, committedCapitalMinor: 25_000_000, preorderCount: 480 },
  'batch.failed': { batchId: ID.c, committedCapitalMinor: 1_000_000, preorderCount: 20 },
  'batch.cancelled': { batchId: ID.c, committedCapitalMinor: 0, preorderCount: 0 },
  'batch.production_started': { batchId: ID.c },
  'batch.update_posted': { batchId: ID.c },
  'batch.delay_proposed': { batchId: ID.c, newEstDispatchBy: NOW },
  'batch.dispatch_started': { batchId: ID.c },
  'batch.dispatched': { batchId: ID.c },
  'batch.delivered': { batchId: ID.c },
  'batch.settled': { batchId: ID.c },
  'preorder.created': { preorderId: ID.d, batchId: ID.c, totalMinor: 49_000, attribution: null },
  'preorder.confirmed': {
    preorderId: ID.d,
    batchId: ID.c,
    buyerUserId: ID.a,
    itemsSubtotalMinor: 49_000,
    units: 10,
    attribution: { channel: 'whatsapp', shareCode: 'Ab3dE7gH' },
    isFirstPreorderForBuyer: true,
  },
  'preorder.cancelled': { preorderId: ID.d, batchId: ID.c },
  'preorder.refund_initiated': { preorderId: ID.d, amountMinor: 49_000, reason: 'BATCH_FAILED' },
  'preorder.refunded': { preorderId: ID.d, amountMinor: 49_000, reason: 'BATCH_FAILED' },
  'preorder.refund_failed': { preorderId: ID.d, amountMinor: 49_000, reason: 'BUYER_CANCELLED' },
  'preorder.shipped': { preorderId: ID.d, carrier: 'Delhivery' },
  'preorder.delivered': { preorderId: ID.d, carrier: 'Delhivery' },
  'preorder.completed': { preorderId: ID.d, carrier: 'Delhivery' },
  'preorder.amendment_response_due': { preorderId: ID.d, dueAt: NOW },
  'grievance.opened': { ticketNumber: 'HL-GR-27-000045', category: 'DAMAGED' },
  'grievance.resolved': { ticketNumber: 'HL-GR-27-000045', category: 'DAMAGED' },
  'payout.released': { batchId: ID.c, netMinor: 9_000_000 },
};

describe('commerce events', () => {
  it('every event type has exactly one payload schema', () => {
    expect(Object.keys(COMMERCE_EVENT_PAYLOAD_SCHEMAS).sort()).toEqual([...COMMERCE_EVENT_TYPES].sort());
    expect(Object.keys(samples).sort()).toEqual([...COMMERCE_EVENT_TYPES].sort());
    expect(new Set(COMMERCE_EVENT_TYPES).size).toBe(COMMERCE_EVENT_TYPES.length);
    expect(COMMERCE_EVENT_TYPES).toHaveLength(43);
  });

  it('event names follow aggregate.snake_case', () => {
    for (const type of COMMERCE_EVENT_TYPES) {
      expect(type).toMatch(/^(seller|product|batch|preorder|grievance|payout)\.[a-z]+(_[a-z]+)*$/);
      expect(commerceEventTypeSchema.safeParse(type).success).toBe(true);
      expect(isCommerceEventType(type)).toBe(true);
      expect(COMMERCE_EVENT_AGGREGATE[type]).toBeDefined();
    }
    expect(isCommerceEventType('campaign.launched')).toBe(false);
    expect(COMMERCE_EVENT_AGGREGATE['seller.verified']).toBe('Organisation');
    expect(COMMERCE_EVENT_AGGREGATE['payout.released']).toBe('Payout');
  });

  it.each(COMMERCE_EVENT_TYPES)('%s accepts its sample payload', (type) => {
    const result = safeParseCommerceEventPayload(type, samples[type]);
    expect(result.error?.issues ?? []).toEqual([]);
    expect(parseCommerceEventPayload(type, samples[type])).toEqual(samples[type]);
  });

  it.each(COMMERCE_EVENT_TYPES)('%s rejects extra keys (no PII smuggling)', (type) => {
    expect(safeParseCommerceEventPayload(type, { ...samples[type], buyerEmail: 'a@b.c' }).success).toBe(false);
  });

  it('rejects negative amounts and non-milestone percentages', () => {
    expect(
      safeParseCommerceEventPayload('payout.released', { batchId: ID.c, netMinor: -1 }).success,
    ).toBe(false);
    expect(
      safeParseCommerceEventPayload('batch.progress_milestone', { batchId: ID.c, pct: 33, committedCapitalMinor: 1 })
        .success,
    ).toBe(false);
  });

  it('rejects PII inside attribution', () => {
    expect(
      safeParseCommerceEventPayload('preorder.created', {
        ...samples['preorder.created'],
        attribution: { channel: 'qr', phone: '+919876543210' },
      }).success,
    ).toBe(false);
  });
});
