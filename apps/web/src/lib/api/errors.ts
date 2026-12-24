import { isApiClientError, type ApiClientError } from '@hunchlabs/api-client';

/**
 * Human messages for API error codes (Plan 02 §11, Plan 01 §11). The API's own `message` is used
 * when a code has no specific copy here; network failures get a retry hint.
 */
const MESSAGES: Readonly<Record<string, string>> = {
  UNAUTHORIZED: 'Please sign in again to continue.',
  FORBIDDEN: "You don't have permission to do this.",
  NOT_FOUND: "We couldn't find that. It may have been removed.",
  RATE_LIMITED: 'Too many attempts. Please wait a minute and try again.',
  SERVICE_UNAVAILABLE: "We couldn't reach HunchLabs. Check your connection and try again.",
  UPSTREAM_ERROR: 'A partner service is not responding. Please try again shortly.',
  INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
  STEP_UP_REQUIRED: 'Confirm it is you to continue.',
  BATCH_NOT_LIVE: 'This batch is not taking pre-orders right now.',
  BATCH_CLOSED: 'This batch has closed for pre-orders.',
  SOLD_OUT: 'That option has just sold out.',
  PER_BUYER_LIMIT_EXCEEDED: 'That is more than one buyer can pre-order in this batch.',
  TOTAL_MISMATCH: 'The total changed. Please review the new total before paying.',
  TERMS_VERSION_MISMATCH: 'The batch terms were updated. Please review them again.',
  NOT_DELIVERABLE: "This batch doesn't deliver to that PIN code yet.",
  SELLER_MEMBER_PURCHASE: "Members of the maker's team can't pre-order from their own batch.",
  SELLER_NOT_VERIFIED: 'Finish verification before doing this.',
  SELLER_CAP_EXCEEDED: 'This is above your current batch limit.',
  PAYOUT_BLOCKED: 'Payouts are on hold for this account. Contact support.',
  MAKER_CHECKER_VIOLATION: 'Someone else must approve this.',
  CONFLICT: 'This changed in the meantime. Refresh and try again.',
  IDEMPOTENCY_KEY_REUSED: 'This request was already sent. Refresh to see the result.',
};

export function apiErrorCode(error: unknown): string | null {
  return isApiClientError(error) ? error.code : null;
}

/** One sentence for a banner or toast. */
export function describeApiError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!isApiClientError(error)) {
    return error instanceof Error && error.message ? error.message : fallback;
  }
  if (error.network) return MESSAGES.SERVICE_UNAVAILABLE ?? fallback;
  if (error.code === 'VALIDATION_ERROR') return error.message || 'Check the highlighted fields.';
  // The API raises CONFLICT for many specific clashes ("This licence number is registered to another
  // business", "This batch is closed"); its message says which, so the copy here is only a fallback.
  if (error.code === 'CONFLICT') return error.message || (MESSAGES.CONFLICT ?? fallback);
  return MESSAGES[error.code] ?? (error.message || fallback);
}

/** `{ "contacts.supportEmail": "Invalid email" }` for inline field errors. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  return isApiClientError(error) ? (error as ApiClientError).fieldErrorMap() : {};
}

/**
 * True when the API answered 404 or 501 for a route it hasn't shipped yet. Only use it for calls to
 * deferred endpoints (batch updates, buyer list, production started), where a 404 can't mean
 * "this record is gone": the page has already loaded the batch itself.
 */
export function isNotAvailableYet(error: unknown): boolean {
  return isApiClientError(error) && !error.network && (error.status === 404 || error.status === 501);
}

/** Request id for support ("quote this reference"). */
export function apiRequestId(error: unknown): string | null {
  return isApiClientError(error) ? error.requestId : null;
}
