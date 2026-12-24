import { Badge, type BadgeTone } from './badge.js';

/**
 * Status vocabularies for the pre-order platform (Plan 02 §10). The keys mirror the enums in
 * `@hunchlabs/contracts`; this package stays dependency-free, so unknown values fall back to a
 * humanised label instead of failing.
 */
export type StatusKind =
  | 'batch'
  | 'preorder'
  | 'product'
  | 'seller'
  | 'refund'
  | 'shipment'
  | 'payout'
  | 'payoutAccount'
  | 'grievance'
  | 'manifest'
  | 'kycCheck'
  | 'document'
  | 'moderation';

export interface StatusMeta {
  label: string;
  tone: BadgeTone;
  /** Pulse dot for "live" states. */
  dot?: boolean;
}

type Vocabulary = Readonly<Record<string, StatusMeta>>;

const BATCH: Vocabulary = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  IN_REVIEW: { label: 'In review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  SCHEDULED: { label: 'Scheduled', tone: 'neutral' },
  LIVE: { label: 'Live', tone: 'primary', dot: true },
  PAUSED: { label: 'Paused', tone: 'warning' },
  CLOSING: { label: 'Closing', tone: 'warning' },
  COLLECTING: { label: 'Collecting payments', tone: 'warning' },
  FUNDED: { label: 'Goal met', tone: 'success' },
  FAILED: { label: 'Goal not met', tone: 'error' },
  IN_PRODUCTION: { label: 'In production', tone: 'primary' },
  DISPATCHING: { label: 'Dispatching', tone: 'primary' },
  DISPATCHED: { label: 'Dispatched', tone: 'success' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  SETTLED: { label: 'Settled', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'error' },
  REFUNDING: { label: 'Refunding', tone: 'warning' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
};

const PREORDER: Vocabulary = {
  RESERVED: { label: 'Reserved', tone: 'neutral' },
  PAYMENT_REQUESTED: { label: 'Payment requested', tone: 'warning' },
  PENDING_PAYMENT: { label: 'Awaiting payment', tone: 'warning' },
  PAYMENT_FAILED: { label: 'Payment failed', tone: 'error' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  LAPSED: { label: 'Lapsed', tone: 'neutral' },
  CANCELLED_BY_BUYER: { label: 'Cancelled', tone: 'neutral' },
  CONFIRMED: { label: 'Confirmed', tone: 'success' },
  LOCKED: { label: 'Goal met', tone: 'success' },
  SHIPPED: { label: 'Shipped', tone: 'primary' },
  DELIVERY_EXCEPTION: { label: 'Delivery issue', tone: 'error' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  REFUNDING: { label: 'Refund in progress', tone: 'warning' },
  PARTIALLY_REFUNDED: { label: 'Partly refunded', tone: 'neutral' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
};

const PRODUCT: Vocabulary = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  IN_REVIEW: { label: 'In review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  ARCHIVED: { label: 'Archived', tone: 'neutral' },
};

const SELLER: Vocabulary = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'warning' },
  IN_REVIEW: { label: 'In review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'warning' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  SUSPENDED: { label: 'Suspended', tone: 'error' },
  OFFBOARDED: { label: 'Offboarded', tone: 'neutral' },
};

const REFUND: Vocabulary = {
  PENDING: { label: 'Refund started', tone: 'warning' },
  PROCESSING: { label: 'Refund processing', tone: 'warning' },
  PROCESSED: { label: 'Refunded', tone: 'success' },
  FAILED: { label: 'Refund failed', tone: 'error' },
  MANUAL_REQUIRED: { label: 'Refund needs attention', tone: 'error' },
  PROCESSED_MANUALLY: { label: 'Refunded', tone: 'success' },
};

const SHIPMENT: Vocabulary = {
  PENDING: { label: 'Not shipped', tone: 'neutral' },
  LABEL_CREATED: { label: 'Label created', tone: 'neutral' },
  HANDED_OVER: { label: 'Handed to courier', tone: 'primary' },
  IN_TRANSIT: { label: 'In transit', tone: 'primary' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', tone: 'primary' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  DELIVERY_FAILED: { label: 'Delivery failed', tone: 'error' },
  RTO_IN_TRANSIT: { label: 'Returning to maker', tone: 'warning' },
  RTO_DELIVERED: { label: 'Returned to maker', tone: 'warning' },
  LOST: { label: 'Lost', tone: 'error' },
  DAMAGED: { label: 'Damaged', tone: 'error' },
};

const PAYOUT: Vocabulary = {
  SCHEDULED: { label: 'Scheduled', tone: 'neutral' },
  AWAITING_APPROVAL: { label: 'Awaiting approval', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  RELEASING: { label: 'Releasing', tone: 'primary' },
  RELEASED: { label: 'Released', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'error' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  CLAWED_BACK: { label: 'Reversed', tone: 'error' },
};

const PAYOUT_ACCOUNT: Vocabulary = {
  PENDING_VERIFICATION: { label: 'Verifying', tone: 'warning' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  NAME_MISMATCH_REVIEW: { label: 'Name check in review', tone: 'warning' },
  FAILED: { label: 'Verification failed', tone: 'error' },
  DISABLED: { label: 'Disabled', tone: 'neutral' },
};

const GRIEVANCE: Vocabulary = {
  OPEN: { label: 'Open', tone: 'warning' },
  ACKNOWLEDGED: { label: 'Acknowledged', tone: 'warning' },
  IN_PROGRESS: { label: 'In progress', tone: 'primary' },
  AWAITING_BUYER: { label: 'Waiting for you', tone: 'warning' },
  RESOLVED: { label: 'Resolved', tone: 'success' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
  ESCALATED: { label: 'Escalated', tone: 'error' },
};

const MANIFEST: Vocabulary = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  LOCKED: { label: 'Locked', tone: 'primary' },
  IN_PROGRESS: { label: 'Shipping', tone: 'primary' },
  COMPLETED: { label: 'Completed', tone: 'success' },
};

const KYC_CHECK: Vocabulary = {
  PENDING: { label: 'Checking', tone: 'warning' },
  PASSED: { label: 'Passed', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'error' },
  MISMATCH: { label: 'Mismatch', tone: 'error' },
  ERROR: { label: 'Could not check', tone: 'warning' },
};

const DOCUMENT: Vocabulary = {
  PENDING: { label: 'In review', tone: 'warning' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  EXPIRED: { label: 'Expired', tone: 'error' },
};

const MODERATION: Vocabulary = {
  OPEN: { label: 'Open', tone: 'warning' },
  IN_REVIEW: { label: 'In review', tone: 'warning' },
  RESOLVED: { label: 'Resolved', tone: 'success' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
  APPROVE: { label: 'Approved', tone: 'success' },
  REQUEST_CHANGES: { label: 'Changes requested', tone: 'warning' },
  REJECT: { label: 'Rejected', tone: 'error' },
};

const VOCABULARIES: Readonly<Record<StatusKind, Vocabulary>> = {
  batch: BATCH,
  preorder: PREORDER,
  product: PRODUCT,
  seller: SELLER,
  refund: REFUND,
  shipment: SHIPMENT,
  payout: PAYOUT,
  payoutAccount: PAYOUT_ACCOUNT,
  grievance: GRIEVANCE,
  manifest: MANIFEST,
  kycCheck: KYC_CHECK,
  document: DOCUMENT,
  moderation: MODERATION,
};

/** `CHANGES_REQUESTED` → "Changes requested". */
export function humaniseEnum(value: string): string {
  const words = value.toLowerCase().split(/[_\s]+/).filter(Boolean);
  if (words.length === 0) return value;
  const sentence = words.join(' ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

export function statusMeta(kind: StatusKind, status: string): StatusMeta {
  return VOCABULARIES[kind][status] ?? { label: humaniseEnum(status), tone: 'neutral' };
}

export interface StatusBadgeProps {
  kind: StatusKind;
  status: string;
  className?: string | undefined;
}

export function StatusBadge({ kind, status, className }: StatusBadgeProps) {
  const meta = statusMeta(kind, status);
  return (
    <Badge tone={meta.tone} dot={meta.dot ?? false} className={className} data-status={status}>
      {meta.label}
    </Badge>
  );
}
