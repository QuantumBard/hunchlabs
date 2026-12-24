import { z } from 'zod';
import { attributionTouchSchema } from '../common/attribution.js';
import { grievanceCategorySchema, legalEntityTypeSchema, refundReasonSchema } from '../common/commerce-enums.js';
import { nonNegativeMoneyMinorSchema } from '../common/money.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

/**
 * Commerce outbox events (Plan 02 §14.2). Payloads carry ids and amounts,
 * never PII; every payload is strict so a stray field (e.g. an address) fails
 * validation at emit time. Consumers must be idempotent on `eventId`; the
 * envelope itself is defined in `events/index.ts`.
 */
export const COMMERCE_EVENT_TYPES = [
  'seller.organisation_created',
  'seller.kyb_submitted',
  'seller.verified',
  'seller.verification_changes_requested',
  'seller.suspended',
  'seller.payout_account_verified',
  'product.submitted',
  'product.approved',
  'product.rejected',
  'batch.submitted',
  'batch.approved',
  'batch.changes_requested',
  'batch.rejected',
  'batch.published',
  'batch.opened',
  'batch.progress_milestone',
  'batch.threshold_reached',
  'batch.cutoff_approaching',
  'batch.close_scheduled',
  'batch.cutoff_extended',
  'batch.funded',
  'batch.failed',
  'batch.cancelled',
  'batch.production_started',
  'batch.update_posted',
  'batch.delay_proposed',
  'batch.dispatch_started',
  'batch.dispatched',
  'batch.delivered',
  'batch.settled',
  'preorder.created',
  'preorder.confirmed',
  'preorder.cancelled',
  'preorder.refund_initiated',
  'preorder.refunded',
  'preorder.refund_failed',
  'preorder.shipped',
  'preorder.delivered',
  'preorder.completed',
  'preorder.amendment_response_due',
  'grievance.opened',
  'grievance.resolved',
  'payout.released',
] as const;
export const commerceEventTypeSchema = z.enum(COMMERCE_EVENT_TYPES);
export type CommerceEventType = z.infer<typeof commerceEventTypeSchema>;

/** Progress milestones that emit `batch.progress_milestone` (percent of target). */
export const BATCH_PROGRESS_MILESTONES = [25, 50, 75, 90, 100] as const;

const organisationOnly = () => z.object({ organisationId: uuidSchema }).strict();
const productRef = () => z.object({ productId: uuidSchema, organisationId: uuidSchema }).strict();
const batchOnly = () => z.object({ batchId: uuidSchema }).strict();
const batchOutcome = () =>
  z
    .object({
      batchId: uuidSchema,
      committedCapitalMinor: nonNegativeMoneyMinorSchema,
      preorderCount: z.number().int().nonnegative(),
    })
    .strict();
const refundEvent = () =>
  z.object({ preorderId: uuidSchema, amountMinor: nonNegativeMoneyMinorSchema, reason: refundReasonSchema }).strict();
const fulfilmentEvent = () => z.object({ preorderId: uuidSchema, carrier: z.string().min(1).max(60) }).strict();
const grievanceEvent = () =>
  z.object({ ticketNumber: z.string().min(1).max(32), category: grievanceCategorySchema }).strict();

/** Attribution copied from checkout (≤ 1 KB, no PII); null when the buyer arrived unattributed. */
const eventAttributionSchema = attributionTouchSchema.nullable();

export const COMMERCE_EVENT_PAYLOAD_SCHEMAS = {
  'seller.organisation_created': z
    .object({
      organisationId: uuidSchema,
      legalEntityType: legalEntityTypeSchema,
      primaryCategoryId: uuidSchema,
    })
    .strict(),
  'seller.kyb_submitted': organisationOnly(),
  'seller.verified': organisationOnly(),
  'seller.verification_changes_requested': organisationOnly(),
  'seller.suspended': organisationOnly(),
  'seller.payout_account_verified': organisationOnly(),

  'product.submitted': productRef(),
  'product.approved': productRef(),
  'product.rejected': productRef(),

  'batch.submitted': batchOnly(),
  'batch.approved': batchOnly(),
  'batch.changes_requested': batchOnly(),
  'batch.rejected': batchOnly(),
  'batch.published': z
    .object({
      batchId: uuidSchema,
      productId: uuidSchema,
      opensAt: isoDateTimeSchema,
      cutoffAt: isoDateTimeSchema,
      targetCapitalMinor: nonNegativeMoneyMinorSchema,
      publicCode: z.string().regex(/^[A-Za-z0-9]{8}$/),
    })
    .strict(),
  'batch.opened': batchOnly(),
  'batch.progress_milestone': z
    .object({
      batchId: uuidSchema,
      /** One of 25 / 50 / 75 / 90 / 100. */
      pct: z.union([z.literal(25), z.literal(50), z.literal(75), z.literal(90), z.literal(100)]),
      committedCapitalMinor: nonNegativeMoneyMinorSchema,
    })
    .strict(),
  'batch.threshold_reached': batchOnly(),
  'batch.cutoff_approaching': z
    .object({
      batchId: uuidSchema,
      cutoffAt: isoDateTimeSchema,
      /** Integer percent of target; may exceed 100. */
      pct: z.number().int().nonnegative(),
    })
    .strict(),
  'batch.close_scheduled': z.object({ batchId: uuidSchema, closeAt: isoDateTimeSchema }).strict(),
  /** The one allowed cutoff extension (≤ 14 days) was applied; buyers are told the new date. */
  'batch.cutoff_extended': z
    .object({ batchId: uuidSchema, amendmentId: uuidSchema, previousCutoffAt: isoDateTimeSchema, newCutoffAt: isoDateTimeSchema })
    .strict(),
  'batch.funded': batchOutcome(),
  'batch.failed': batchOutcome(),
  'batch.cancelled': batchOutcome(),
  'batch.production_started': batchOnly(),
  'batch.update_posted': batchOnly(),
  'batch.delay_proposed': z.object({ batchId: uuidSchema, newEstDispatchBy: isoDateTimeSchema }).strict(),
  'batch.dispatch_started': batchOnly(),
  'batch.dispatched': batchOnly(),
  'batch.delivered': batchOnly(),
  'batch.settled': batchOnly(),

  'preorder.created': z
    .object({
      preorderId: uuidSchema,
      batchId: uuidSchema,
      totalMinor: nonNegativeMoneyMinorSchema,
      attribution: eventAttributionSchema,
    })
    .strict(),
  'preorder.confirmed': z
    .object({
      preorderId: uuidSchema,
      batchId: uuidSchema,
      /** Internal id only (no contact data); consumers resolve recipients via the identity module. */
      buyerUserId: uuidSchema,
      itemsSubtotalMinor: nonNegativeMoneyMinorSchema,
      units: z.number().int().positive(),
      attribution: eventAttributionSchema,
      isFirstPreorderForBuyer: z.boolean(),
    })
    .strict(),
  'preorder.cancelled': z.object({ preorderId: uuidSchema, batchId: uuidSchema }).strict(),
  'preorder.refund_initiated': refundEvent(),
  'preorder.refunded': refundEvent(),
  'preorder.refund_failed': refundEvent(),
  'preorder.shipped': fulfilmentEvent(),
  'preorder.delivered': fulfilmentEvent(),
  'preorder.completed': fulfilmentEvent(),
  'preorder.amendment_response_due': z.object({ preorderId: uuidSchema, dueAt: isoDateTimeSchema }).strict(),

  'grievance.opened': grievanceEvent(),
  'grievance.resolved': grievanceEvent(),

  'payout.released': z.object({ batchId: uuidSchema, netMinor: nonNegativeMoneyMinorSchema }).strict(),
} as const satisfies Record<CommerceEventType, z.ZodTypeAny>;

export type CommerceEventPayloadSchemas = typeof COMMERCE_EVENT_PAYLOAD_SCHEMAS;
export type CommerceEventPayload<T extends CommerceEventType> = z.infer<CommerceEventPayloadSchemas[T]>;

/** Aggregate each event is recorded against (`OutboxEvent.aggregateType`). */
export const COMMERCE_EVENT_AGGREGATE: Readonly<
  Record<CommerceEventType, 'Organisation' | 'Product' | 'Batch' | 'Preorder' | 'Grievance' | 'Payout'>
> = Object.fromEntries(
  COMMERCE_EVENT_TYPES.map((type) => {
    const prefix = type.slice(0, type.indexOf('.'));
    const aggregate =
      prefix === 'seller'
        ? 'Organisation'
        : prefix === 'product'
          ? 'Product'
          : prefix === 'batch'
            ? 'Batch'
            : prefix === 'preorder'
              ? 'Preorder'
              : prefix === 'grievance'
                ? 'Grievance'
                : 'Payout';
    return [type, aggregate];
  }),
) as Record<CommerceEventType, 'Organisation' | 'Product' | 'Batch' | 'Preorder' | 'Grievance' | 'Payout'>;

export function isCommerceEventType(value: string): value is CommerceEventType {
  return (COMMERCE_EVENT_TYPES as readonly string[]).includes(value);
}

/** Validates a payload for its event type; throws `ZodError` on mismatch or extra keys. */
export function parseCommerceEventPayload<T extends CommerceEventType>(
  type: T,
  payload: unknown,
): CommerceEventPayload<T> {
  return COMMERCE_EVENT_PAYLOAD_SCHEMAS[type].parse(payload) as CommerceEventPayload<T>;
}

export function safeParseCommerceEventPayload<T extends CommerceEventType>(
  type: T,
  payload: unknown,
): z.SafeParseReturnType<unknown, CommerceEventPayload<T>> {
  return COMMERCE_EVENT_PAYLOAD_SCHEMAS[type].safeParse(payload) as z.SafeParseReturnType<
    unknown,
    CommerceEventPayload<T>
  >;
}
