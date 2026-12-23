import { InvalidStateTransitionError } from './errors.js';

export type CampaignState =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SCHEDULED'
  | 'LIVE'
  | 'PAUSED'
  | 'COMPLETED'
  | 'CANCELLED';

const CAMPAIGN_TRANSITIONS: Record<CampaignState, readonly CampaignState[]> = {
  DRAFT: ['SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['IN_REVIEW', 'CANCELLED'],
  IN_REVIEW: ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'],
  CHANGES_REQUESTED: ['SUBMITTED', 'CANCELLED'],
  APPROVED: ['SCHEDULED', 'LIVE', 'CANCELLED'],
  REJECTED: [],
  SCHEDULED: ['LIVE', 'CANCELLED'],
  LIVE: ['PAUSED', 'COMPLETED', 'CANCELLED'],
  PAUSED: ['LIVE', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function assertCampaignTransition(from: CampaignState, to: CampaignState): void {
  if (!CAMPAIGN_TRANSITIONS[from].includes(to)) {
    throw new InvalidStateTransitionError('Campaign', from, to);
  }
}

export type QuoteState = 'DRAFT' | 'ISSUED' | 'ACCEPTED' | 'EXPIRED' | 'SUPERSEDED' | 'CANCELLED';

const QUOTE_TRANSITIONS: Record<QuoteState, readonly QuoteState[]> = {
  DRAFT: ['ISSUED', 'CANCELLED'],
  ISSUED: ['ACCEPTED', 'EXPIRED', 'SUPERSEDED', 'CANCELLED'],
  ACCEPTED: [],
  EXPIRED: [],
  SUPERSEDED: [],
  CANCELLED: [],
};

export function assertQuoteTransition(from: QuoteState, to: QuoteState): void {
  if (!QUOTE_TRANSITIONS[from].includes(to)) {
    throw new InvalidStateTransitionError('CampaignQuote', from, to);
  }
}

export type OrderState =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'PAYMENT_FAILED'
  | 'CANCELLED';

const ORDER_TRANSITIONS: Record<OrderState, readonly OrderState[]> = {
  PENDING_PAYMENT: ['PAID', 'PAYMENT_FAILED', 'CANCELLED'],
  PAID: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  REFUNDED: [],
  PAYMENT_FAILED: ['PENDING_PAYMENT', 'CANCELLED'],
  CANCELLED: [],
};

export function assertOrderTransition(from: OrderState, to: OrderState): void {
  if (!ORDER_TRANSITIONS[from].includes(to)) {
    throw new InvalidStateTransitionError('CampaignOrder', from, to);
  }
}
