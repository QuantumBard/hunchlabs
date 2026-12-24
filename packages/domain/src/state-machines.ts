import { DomainError, InvalidStateTransitionError } from './errors.js';

/**
 * Pure transition tables for Plan 02 §10. Preconditions (guards) live in
 * `guards.ts`; persistence, audit and outbox writes happen in the API/application
 * layer in the same transaction as the status change.
 *
 * Interpretation notes are written next to every edge that is not a literal
 * transcription of the plan.
 */

export interface StateMachine<S extends string> {
  readonly entity: string;
  /** States in declaration order (the exported `X_STATUSES` tuple). */
  readonly states: readonly S[];
  readonly transitions: Readonly<Record<S, readonly S[]>>;
  /** True iff `from → to` is a listed edge. Unknown runtime strings return false. */
  can(from: S, to: S): boolean;
  /** Throws {@link InvalidStateTransitionError} unless `from → to` is a listed edge. */
  assert(from: S, to: S): void;
  nextStates(from: S): readonly S[];
  /** A state with no outgoing edges. */
  isTerminal(state: S): boolean;
}

export function defineStateMachine<S extends string>(
  entity: string,
  states: readonly S[],
  transitions: Record<S, readonly S[]>,
): StateMachine<S> {
  const known = new Set<string>(states);
  const keys = Object.keys(transitions);
  if (known.size !== states.length || keys.length !== states.length || keys.some((k) => !known.has(k))) {
    throw new DomainError(
      'INVALID_STATE_MACHINE',
      `${entity}: the transition table must list every declared state exactly once.`,
    );
  }
  for (const from of states) {
    for (const to of transitions[from]) {
      if (!known.has(to)) {
        throw new DomainError(
          'INVALID_STATE_MACHINE',
          `${entity}: transition ${from} → ${to} targets an undeclared state.`,
        );
      }
    }
  }
  const frozen = Object.freeze(
    Object.fromEntries(states.map((s) => [s, Object.freeze([...transitions[s]])])),
  ) as Readonly<Record<S, readonly S[]>>;

  const can = (from: S, to: S): boolean => {
    const next = (frozen as Partial<Record<string, readonly string[]>>)[from];
    return next !== undefined && next.includes(to);
  };

  return Object.freeze({
    entity,
    states: Object.freeze([...states]),
    transitions: frozen,
    can,
    assert(from: S, to: S): void {
      if (!can(from, to)) {
        throw new InvalidStateTransitionError(entity, from, to);
      }
    },
    nextStates(from: S): readonly S[] {
      return (frozen as Partial<Record<string, readonly S[]>>)[from] ?? [];
    },
    isTerminal(state: S): boolean {
      const next = (frozen as Partial<Record<string, readonly S[]>>)[state];
      return next !== undefined && next.length === 0;
    },
  });
}

// ---------------------------------------------------------------------------
// 10.1 Seller verification (`SellerProfile.verificationStatus`)
// ---------------------------------------------------------------------------

export const SELLER_VERIFICATION_STATUSES = [
  'NOT_STARTED',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
  'OFFBOARDED',
] as const;
export type SellerVerificationStatus = (typeof SELLER_VERIFICATION_STATUSES)[number];

export const SELLER_VERIFICATION_TRANSITIONS: Record<
  SellerVerificationStatus,
  readonly SellerVerificationStatus[]
> = {
  NOT_STARTED: ['SUBMITTED'],
  SUBMITTED: ['IN_REVIEW'],
  IN_REVIEW: ['VERIFIED', 'CHANGES_REQUESTED', 'REJECTED'],
  CHANGES_REQUESTED: ['SUBMITTED'],
  // VERIFIED → IN_REVIEW on a material change (legal name, GSTIN, entity type, signatory).
  // No direct VERIFIED → OFFBOARDED: the plan routes offboarding through SUSPENDED.
  VERIFIED: ['SUSPENDED', 'IN_REVIEW'],
  // REJECTED → SUBMITTED only after 30 days or an admin re-open (see `sellerResubmissionBlockers`).
  REJECTED: ['SUBMITTED'],
  SUSPENDED: ['VERIFIED', 'OFFBOARDED'],
  OFFBOARDED: [],
};

export const sellerVerificationStateMachine = defineStateMachine(
  'SellerVerification',
  SELLER_VERIFICATION_STATUSES,
  SELLER_VERIFICATION_TRANSITIONS,
);
export const canTransitionSellerVerification = sellerVerificationStateMachine.can;
export const assertSellerVerificationTransition = sellerVerificationStateMachine.assert;

// ---------------------------------------------------------------------------
// 10.2 Product
// ---------------------------------------------------------------------------

export const PRODUCT_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_TRANSITIONS: Record<ProductStatus, readonly ProductStatus[]> = {
  DRAFT: ['IN_REVIEW'],
  IN_REVIEW: ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'],
  CHANGES_REQUESTED: ['IN_REVIEW'],
  // APPROVED → IN_REVIEW on an edit to compliance fields / label media (live batches keep their snapshot).
  // APPROVED → ARCHIVED only when no batch is active (see `productArchiveBlockers`).
  APPROVED: ['IN_REVIEW', 'ARCHIVED'],
  // The plan lists no exit from REJECTED; treated as terminal (conservative).
  REJECTED: [],
  ARCHIVED: [],
};

export const productStateMachine = defineStateMachine('Product', PRODUCT_STATUSES, PRODUCT_TRANSITIONS);
export const canTransitionProduct = productStateMachine.can;
export const assertProductTransition = productStateMachine.assert;

// ---------------------------------------------------------------------------
// 10.3 Batch
// ---------------------------------------------------------------------------

export const BATCH_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'LIVE',
  'PAUSED',
  'CLOSING',
  'COLLECTING',
  'FUNDED',
  'FAILED',
  'IN_PRODUCTION',
  'DISPATCHING',
  'DISPATCHED',
  'DELIVERED',
  'SETTLED',
  'CANCELLED',
  'REFUNDING',
  'REFUNDED',
] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const BATCH_TRANSITIONS: Record<BatchStatus, readonly BatchStatus[]> = {
  DRAFT: ['IN_REVIEW', 'CANCELLED'],
  IN_REVIEW: ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED', 'CANCELLED'],
  CHANGES_REQUESTED: ['IN_REVIEW', 'CANCELLED'],
  // publish: SCHEDULED when opensAt is in the future, LIVE when opensAt ≤ now.
  APPROVED: ['SCHEDULED', 'LIVE', 'CANCELLED'],
  REJECTED: [],
  SCHEDULED: ['LIVE', 'CANCELLED'],
  // LIVE → COLLECTING is RESERVE_THEN_PAY only (guard: paymentMode).
  LIVE: ['PAUSED', 'CLOSING', 'COLLECTING', 'FUNDED', 'FAILED', 'CANCELLED'],
  // PAUSED → COLLECTING is not listed in the plan (only "LIVE | CLOSING → COLLECTING"); omitted.
  PAUSED: ['LIVE', 'FUNDED', 'FAILED', 'CANCELLED'],
  CLOSING: ['COLLECTING', 'FUNDED', 'FAILED', 'CANCELLED'],
  // RESERVE_THEN_PAY 72-h payment window. The plan lists no cancel edge from COLLECTING;
  // omitted (conservative): the window closes into FUNDED or FAILED.
  COLLECTING: ['FUNDED', 'FAILED'],
  FUNDED: ['IN_PRODUCTION', 'CANCELLED'],
  // IN_PRODUCTION → REFUNDING when dispatchDeadlineAt passed without dispatch (admin confirms).
  IN_PRODUCTION: ['DISPATCHING', 'CANCELLED', 'REFUNDING'],
  DISPATCHING: ['DISPATCHED'],
  DISPATCHED: ['DELIVERED'],
  DELIVERED: ['SETTLED'],
  SETTLED: [],
  FAILED: ['REFUNDING'],
  // CANCELLED is terminal when reached before any money (DRAFT…SCHEDULED); after LIVE the
  // plan continues CANCELLED → REFUNDING. The table therefore allows the edge and the guard
  // `batchCancellationRequiresRefund` decides whether it must be taken.
  CANCELLED: ['REFUNDING'],
  REFUNDING: ['REFUNDED'],
  REFUNDED: [],
};

export const batchStateMachine = defineStateMachine('Batch', BATCH_STATUSES, BATCH_TRANSITIONS);
export const canTransitionBatch = batchStateMachine.can;
export const assertBatchTransition = batchStateMachine.assert;

/** Batch states that take new pre-orders (subject to closeAt and capacity). */
export const BATCH_ORDERABLE_STATUSES: readonly BatchStatus[] = ['LIVE'];
/** Batch states in which buyers may still cancel before `closeAt` (§5.5). */
export const BATCH_BUYER_CANCELLABLE_STATUSES: readonly BatchStatus[] = ['LIVE', 'PAUSED', 'CLOSING'];
/** Batch states reached after money was collected; cancelling from them requires refunds. */
export const BATCH_MONEY_STATUSES: readonly BatchStatus[] = [
  'LIVE',
  'PAUSED',
  'CLOSING',
  'COLLECTING',
  'FUNDED',
  'IN_PRODUCTION',
];
/**
 * "Active" batches for the product-archive guard (§10.2 "no batch in LIVE…SETTLED").
 * Interpretation: every state where a batch is live, will go live, or still moves money;
 * SETTLED itself is terminal and does not block archiving.
 */
export const BATCH_ACTIVE_STATUSES: readonly BatchStatus[] = [
  'SCHEDULED',
  'LIVE',
  'PAUSED',
  'CLOSING',
  'COLLECTING',
  'FUNDED',
  'IN_PRODUCTION',
  'DISPATCHING',
  'DISPATCHED',
  'DELIVERED',
  'REFUNDING',
];

// ---------------------------------------------------------------------------
// 10.4 Pre-order
// ---------------------------------------------------------------------------

export const PREORDER_STATUSES = [
  'RESERVED',
  'PAYMENT_REQUESTED',
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'EXPIRED',
  'LAPSED',
  'CANCELLED_BY_BUYER',
  'CONFIRMED',
  'LOCKED',
  'SHIPPED',
  'DELIVERY_EXCEPTION',
  'DELIVERED',
  'COMPLETED',
  'REFUNDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export type PreorderStatus = (typeof PREORDER_STATUSES)[number];

export const PREORDER_TRANSITIONS: Record<PreorderStatus, readonly PreorderStatus[]> = {
  // RESERVE_THEN_PAY only. RESERVED → LAPSED is an interpretation: the plan lists no exit for
  // a reservation whose batch is cancelled/failed before COLLECTING; LAPSED (no money) avoids a
  // dead state.
  RESERVED: ['PAYMENT_REQUESTED', 'CANCELLED_BY_BUYER', 'LAPSED'],
  PAYMENT_REQUESTED: ['CONFIRMED', 'LAPSED'],
  PENDING_PAYMENT: ['CONFIRMED', 'PAYMENT_FAILED', 'EXPIRED'],
  // PAYMENT_FAILED → PENDING_PAYMENT (retry within the reservation window). PAYMENT_FAILED →
  // EXPIRED is an interpretation: once the window passes without a retry the hold expires.
  PAYMENT_FAILED: ['PENDING_PAYMENT', 'EXPIRED'],
  // Terminal; a payment captured after expiry is auto-refunded at the Payment level
  // (reason LATE_PAYMENT_CAPTURE) without reviving the pre-order.
  EXPIRED: [],
  LAPSED: [],
  CANCELLED_BY_BUYER: [],
  // CONFIRMED → REFUNDING: buyer cancel before close | batch FAILED | batch CANCELLED | fraud void.
  CONFIRMED: ['LOCKED', 'REFUNDING'],
  // LOCKED → REFUNDING: seller cancel | delay opt-out | dispatch deadline missed.
  LOCKED: ['SHIPPED', 'REFUNDING'],
  SHIPPED: ['DELIVERED', 'DELIVERY_EXCEPTION'],
  // DELIVERY_EXCEPTION → SHIPPED (re-ship) | REFUNDING (RTO / lost / damaged).
  DELIVERY_EXCEPTION: ['SHIPPED', 'REFUNDING'],
  // DELIVERED → REFUNDING on an upheld damage/defect grievance (full or partial).
  DELIVERED: ['COMPLETED', 'REFUNDING'],
  COMPLETED: [],
  REFUNDING: ['REFUNDED', 'PARTIALLY_REFUNDED'],
  // The plan lists no exit from PARTIALLY_REFUNDED; treated as terminal (conservative).
  PARTIALLY_REFUNDED: [],
  REFUNDED: [],
};

export const preorderStateMachine = defineStateMachine('Preorder', PREORDER_STATUSES, PREORDER_TRANSITIONS);
export const canTransitionPreorder = preorderStateMachine.can;
export const assertPreorderTransition = preorderStateMachine.assert;

// ---------------------------------------------------------------------------
// 10.5 Payment
// ---------------------------------------------------------------------------

export const PAYMENT_STATUSES = [
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'FAILED',
  'DISPUTED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  // No CREATED → CAPTURED shortcut: handlers fetch the provider state and step through AUTHORIZED.
  CREATED: ['AUTHORIZED', 'FAILED'],
  AUTHORIZED: ['CAPTURED', 'FAILED'],
  // CAPTURED → REFUNDED (single full refund) is read from the chain "CAPTURED → PARTIALLY_REFUNDED → REFUNDED".
  CAPTURED: ['PARTIALLY_REFUNDED', 'REFUNDED', 'DISPUTED'],
  // Self-edge: a further partial refund. DISPUTED from PARTIALLY_REFUNDED is an interpretation
  // (a chargeback can arrive after a partial refund).
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED', 'DISPUTED'],
  REFUNDED: [],
  FAILED: [],
  // Won → back to CAPTURED (or PARTIALLY_REFUNDED if the dispute was raised after a partial
  // refund; the caller restores the previous state). Lost → REFUNDED.
  DISPUTED: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
};

export const paymentStateMachine = defineStateMachine('Payment', PAYMENT_STATUSES, PAYMENT_TRANSITIONS);
export const canTransitionPayment = paymentStateMachine.can;
export const assertPaymentTransition = paymentStateMachine.assert;

// ---------------------------------------------------------------------------
// 10.5 Refund
// ---------------------------------------------------------------------------

export const REFUND_STATUSES = [
  'PENDING',
  'PROCESSING',
  'PROCESSED',
  'FAILED',
  'MANUAL_REQUIRED',
  'PROCESSED_MANUALLY',
] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const REFUND_TRANSITIONS: Record<RefundStatus, readonly RefundStatus[]> = {
  PENDING: ['PROCESSING'],
  PROCESSING: ['PROCESSED', 'FAILED'],
  PROCESSED: [],
  // FAILED → PROCESSING is a retry (≤ 3 with back-off, see `refundRetryAllowed`);
  // FAILED → MANUAL_REQUIRED once retries are exhausted (buyer supplies VPA/bank).
  FAILED: ['PROCESSING', 'MANUAL_REQUIRED'],
  MANUAL_REQUIRED: ['PROCESSED_MANUALLY'],
  PROCESSED_MANUALLY: [],
};

export const refundStateMachine = defineStateMachine('Refund', REFUND_STATUSES, REFUND_TRANSITIONS);
export const canTransitionRefund = refundStateMachine.can;
export const assertRefundTransition = refundStateMachine.assert;

// ---------------------------------------------------------------------------
// 10.5 Payout (a release decision; executes as a hold release at the PA)
// ---------------------------------------------------------------------------

export const PAYOUT_STATUSES = [
  'SCHEDULED',
  'AWAITING_APPROVAL',
  'APPROVED',
  'RELEASING',
  'RELEASED',
  'FAILED',
  'CANCELLED',
  'CLAWED_BACK',
] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const PAYOUT_TRANSITIONS: Record<PayoutStatus, readonly PayoutStatus[]> = {
  SCHEDULED: ['AWAITING_APPROVAL', 'CANCELLED'],
  AWAITING_APPROVAL: ['APPROVED', 'CANCELLED'],
  // APPROVED → RELEASING is gated by I-6 (`payoutReleaseBlockers`). No APPROVED → CANCELLED
  // edge in the plan; omitted (conservative).
  APPROVED: ['RELEASING'],
  RELEASING: ['RELEASED', 'FAILED'],
  RELEASED: ['CLAWED_BACK'],
  FAILED: ['RELEASING'],
  CANCELLED: [],
  CLAWED_BACK: [],
};

export const payoutStateMachine = defineStateMachine('Payout', PAYOUT_STATUSES, PAYOUT_TRANSITIONS);
export const canTransitionPayout = payoutStateMachine.can;
export const assertPayoutTransition = payoutStateMachine.assert;

// ---------------------------------------------------------------------------
// 10.5 Shipment
// ---------------------------------------------------------------------------

export const SHIPMENT_STATUSES = [
  'PENDING',
  'LABEL_CREATED',
  'HANDED_OVER',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RTO_IN_TRANSIT',
  'RTO_DELIVERED',
  'LOST',
  'DAMAGED',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** "In flight" for the "any in-flight → LOST | DAMAGED" rule. */
export const SHIPMENT_IN_FLIGHT_STATUSES: readonly ShipmentStatus[] = [
  'HANDED_OVER',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
  'RTO_IN_TRANSIT',
];

export const SHIPMENT_TRANSITIONS: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  // PENDING → HANDED_OVER is an interpretation for the MVP manual-courier flow (§7.1 step 5:
  // the seller records carrier + AWB and the shipment becomes HANDED_OVER without a label step).
  PENDING: ['LABEL_CREATED', 'HANDED_OVER'],
  LABEL_CREATED: ['HANDED_OVER'],
  // HANDED_OVER/IN_TRANSIT → DELIVERED are interpretations for manual carriers: buyer
  // confirmation or "deemed delivered 10 days after handover" (§7.1 step 7) without tracking events.
  HANDED_OVER: ['IN_TRANSIT', 'DELIVERED', 'LOST', 'DAMAGED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'LOST', 'DAMAGED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'LOST', 'DAMAGED'],
  DELIVERED: [],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY', 'RTO_IN_TRANSIT', 'LOST', 'DAMAGED'],
  RTO_IN_TRANSIT: ['RTO_DELIVERED', 'LOST', 'DAMAGED'],
  RTO_DELIVERED: [],
  LOST: [],
  DAMAGED: [],
};

export const shipmentStateMachine = defineStateMachine('Shipment', SHIPMENT_STATUSES, SHIPMENT_TRANSITIONS);
export const canTransitionShipment = shipmentStateMachine.can;
export const assertShipmentTransition = shipmentStateMachine.assert;

// ---------------------------------------------------------------------------
// 10.5 Grievance
// ---------------------------------------------------------------------------

export const GRIEVANCE_STATUSES = [
  'OPEN',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'AWAITING_BUYER',
  'RESOLVED',
  'CLOSED',
  'ESCALATED',
] as const;
export type GrievanceStatus = (typeof GRIEVANCE_STATUSES)[number];

export const GRIEVANCE_TRANSITIONS: Record<GrievanceStatus, readonly GrievanceStatus[]> = {
  OPEN: ['ACKNOWLEDGED', 'ESCALATED'],
  ACKNOWLEDGED: ['IN_PROGRESS', 'ESCALATED'],
  IN_PROGRESS: ['AWAITING_BUYER', 'RESOLVED', 'ESCALATED'],
  // AWAITING_BUYER → RESOLVED is not listed; the case goes back to IN_PROGRESS first.
  AWAITING_BUYER: ['IN_PROGRESS', 'ESCALATED'],
  // "any → ESCALATED" read as every non-terminal state, including RESOLVED (buyer disputes the
  // resolution); CLOSED is terminal and ESCALATED does not self-loop.
  RESOLVED: ['CLOSED', 'ESCALATED'],
  CLOSED: [],
  ESCALATED: ['IN_PROGRESS'],
};

export const grievanceStateMachine = defineStateMachine('Grievance', GRIEVANCE_STATUSES, GRIEVANCE_TRANSITIONS);
export const canTransitionGrievance = grievanceStateMachine.can;
export const assertGrievanceTransition = grievanceStateMachine.assert;

// ---------------------------------------------------------------------------
// Dispatch manifest (§7.1, §9.2 `ManifestStatus`; the plan gives states, not edges)
// ---------------------------------------------------------------------------

export const MANIFEST_STATUSES = ['DRAFT', 'LOCKED', 'IN_PROGRESS', 'COMPLETED'] as const;
export type ManifestStatus = (typeof MANIFEST_STATUSES)[number];

export const MANIFEST_TRANSITIONS: Record<ManifestStatus, readonly ManifestStatus[]> = {
  DRAFT: ['LOCKED'],
  // First handover moves the manifest to IN_PROGRESS; all shipments terminal → COMPLETED.
  LOCKED: ['IN_PROGRESS'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
};

export const manifestStateMachine = defineStateMachine('DispatchManifest', MANIFEST_STATUSES, MANIFEST_TRANSITIONS);
export const canTransitionManifest = manifestStateMachine.can;
export const assertManifestTransition = manifestStateMachine.assert;

// ---------------------------------------------------------------------------
// Batch terms version (§5.3: immutable once PUBLISHED)
// ---------------------------------------------------------------------------

export const TERMS_VERSION_STATUSES = ['DRAFT', 'PUBLISHED', 'SUPERSEDED'] as const;
export type TermsVersionStatus = (typeof TERMS_VERSION_STATUSES)[number];

export const TERMS_VERSION_TRANSITIONS: Record<TermsVersionStatus, readonly TermsVersionStatus[]> = {
  DRAFT: ['PUBLISHED'],
  PUBLISHED: ['SUPERSEDED'],
  SUPERSEDED: [],
};

export const termsVersionStateMachine = defineStateMachine(
  'BatchTermsVersion',
  TERMS_VERSION_STATUSES,
  TERMS_VERSION_TRANSITIONS,
);
export const canTransitionTermsVersion = termsVersionStateMachine.can;
export const assertTermsVersionTransition = termsVersionStateMachine.assert;

// ---------------------------------------------------------------------------
// Chargeback (§8.4; the plan names the model but not its states — own design)
// ---------------------------------------------------------------------------

export const CHARGEBACK_STATUSES = ['OPEN', 'EVIDENCE_SUBMITTED', 'WON', 'LOST', 'ACCEPTED'] as const;
export type ChargebackStatus = (typeof CHARGEBACK_STATUSES)[number];

export const CHARGEBACK_TRANSITIONS: Record<ChargebackStatus, readonly ChargebackStatus[]> = {
  // OPEN → ACCEPTED: accept instead of fighting (e.g. batch still LIVE, §8.4).
  // OPEN → LOST: no response before `respondBy`.
  OPEN: ['EVIDENCE_SUBMITTED', 'ACCEPTED', 'LOST'],
  EVIDENCE_SUBMITTED: ['WON', 'LOST'],
  WON: [],
  LOST: [],
  ACCEPTED: [],
};

export const chargebackStateMachine = defineStateMachine('Chargeback', CHARGEBACK_STATUSES, CHARGEBACK_TRANSITIONS);
export const canTransitionChargeback = chargebackStateMachine.can;
export const assertChargebackTransition = chargebackStateMachine.assert;

/** Every machine, keyed by entity name (for tooling and exhaustive tests). */
export const STATE_MACHINES = {
  SellerVerification: sellerVerificationStateMachine,
  Product: productStateMachine,
  Batch: batchStateMachine,
  Preorder: preorderStateMachine,
  Payment: paymentStateMachine,
  Refund: refundStateMachine,
  Payout: payoutStateMachine,
  Shipment: shipmentStateMachine,
  Grievance: grievanceStateMachine,
  Manifest: manifestStateMachine,
  TermsVersion: termsVersionStateMachine,
  Chargeback: chargebackStateMachine,
} as const;
