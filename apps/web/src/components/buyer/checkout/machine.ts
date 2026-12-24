/**
 * Checkout state machine (Plan 02 §11.5, Plan 03 G23): phone OTP only, at most three screens,
 * total including delivery before payment, nothing pre-ticked.
 *
 * Screens: 1. Choose (tiers, quantity, PIN → serviceability, estimated total)
 *          2. Details (inline phone OTP when needed, delivery address)
 *          3. Review & pay (server quote, unticked terms consent, provider checkout)
 * then `paying` → `confirming` (poll until the webhook confirms) → `confirmed` | `failed`.
 *
 * Pure and framework-free so it can be unit-tested; side effects live in the page component.
 */
import type {
  CheckoutItemInput,
  CheckoutQuoteDto,
  PreorderStatus,
  PublicBatchDto,
  ServiceabilityDto,
} from '@hunchlabs/contracts';
import type { CheckoutPayment } from '@hunchlabs/api-client';

export type CheckoutStep =
  | 'select'
  | 'identify'
  | 'address'
  | 'review'
  | 'paying'
  | 'confirming'
  | 'confirmed'
  | 'failed'
  | 'closed';

/** The three visible screens (G23). */
export type CheckoutScreen = 'choose' | 'details' | 'pay' | 'done';

/** Why a PIN can't be served, as the buyer reads it (from `GET /public/batches/:id/serviceability`). */
export const NOT_SERVICEABLE: Readonly<Record<NonNullable<ServiceabilityDto['reason']>, string>> = {
  NO_ZONE_MATCH: "This batch doesn't deliver to that PIN code yet.",
  UNKNOWN_PINCODE: "We couldn't find that PIN code. Please check it.",
  NON_DELIVERY_PINCODE: "Couriers don't deliver to that PIN code.",
  INTRA_STATE_ONLY: 'This maker can only ship within their own state for now.',
};

/** Null when the batch delivers to the PIN, otherwise the sentence to show. */
export function serviceabilityProblem(service: Pick<ServiceabilityDto, 'serviceable' | 'reason'>): string | null {
  if (service.serviceable) return null;
  return NOT_SERVICEABLE[service.reason ?? 'NO_ZONE_MATCH'];
}

export function screenForStep(step: CheckoutStep): CheckoutScreen {
  switch (step) {
    case 'select':
      return 'choose';
    case 'identify':
    case 'address':
      return 'details';
    case 'review':
    case 'paying':
    case 'confirming':
      return 'pay';
    default:
      return 'done';
  }
}

export interface CheckoutNotice {
  tone: 'info' | 'warning' | 'error';
  message: string;
  code?: string | undefined;
}

export interface CheckoutState {
  step: CheckoutStep;
  /** tierId → quantity (absent or 0 = not chosen). */
  quantities: Readonly<Record<string, number>>;
  pincode: string;
  serviceability: ServiceabilityDto | null;
  addressId: string | null;
  quote: CheckoutQuoteDto | null;
  /** Explicit, unticked consent to the batch terms (Plan 02 §4.4 checkout row). */
  termsAccepted: boolean;
  /** Optional "recent pre-orders" ticker consent (initial + city), unticked. */
  publicDisplayConsent: boolean;
  /** Stable per attempt so retries never double-reserve; reset whenever the cart changes. */
  attemptKey: string | null;
  preorderId: string | null;
  payment: CheckoutPayment | null;
  reservationExpiresAt: string | null;
  finalStatus: PreorderStatus | null;
  notice: CheckoutNotice | null;
}

export const initialCheckoutState: CheckoutState = {
  step: 'select',
  quantities: {},
  pincode: '',
  serviceability: null,
  addressId: null,
  quote: null,
  termsAccepted: false,
  publicDisplayConsent: false,
  attemptKey: null,
  preorderId: null,
  payment: null,
  reservationExpiresAt: null,
  finalStatus: null,
  notice: null,
};

export type CheckoutEvent =
  | { type: 'SET_QUANTITY'; tierId: string; quantity: number }
  | { type: 'SET_PINCODE'; pincode: string }
  | { type: 'SERVICEABILITY_RESULT'; result: ServiceabilityDto }
  | { type: 'CONTINUE'; signedIn: boolean; phoneVerified: boolean }
  | { type: 'IDENTIFIED' }
  | { type: 'ADDRESS_SELECTED'; addressId: string; pincode: string }
  | { type: 'QUOTE_RECEIVED'; quote: CheckoutQuoteDto; attemptKey: string }
  | { type: 'SET_TERMS_ACCEPTED'; value: boolean }
  | { type: 'SET_DISPLAY_CONSENT'; value: boolean }
  | {
      type: 'PREORDER_CREATED';
      preorderId: string;
      payment: CheckoutPayment | null;
      reservationExpiresAt: string | null;
    }
  | { type: 'PAYMENT_SUBMITTED' }
  | { type: 'PAYMENT_DISMISSED' }
  | { type: 'PREORDER_STATUS'; status: PreorderStatus }
  | { type: 'API_ERROR'; code: string; message: string }
  | { type: 'BACK' }
  | { type: 'DISMISS_NOTICE' };

const CONFIRMED_STATUSES: ReadonlySet<PreorderStatus> = new Set([
  'CONFIRMED',
  'LOCKED',
  'SHIPPED',
  'DELIVERY_EXCEPTION',
  'DELIVERED',
  'COMPLETED',
]);
const FAILED_STATUSES: ReadonlySet<PreorderStatus> = new Set([
  'PAYMENT_FAILED',
  'EXPIRED',
  'LAPSED',
  'CANCELLED_BY_BUYER',
  'REFUNDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
]);

/** Where a polled pre-order stands after payment. RESERVED is final for reserve-then-pay batches. */
export function classifyPreorderStatus(status: PreorderStatus, reserveOnly = false): 'confirmed' | 'failed' | 'pending' {
  if (CONFIRMED_STATUSES.has(status)) return 'confirmed';
  if (FAILED_STATUSES.has(status)) return 'failed';
  if (reserveOnly && status === 'RESERVED') return 'confirmed';
  return 'pending';
}

function cartChanged(state: CheckoutState): CheckoutState {
  return { ...state, quote: null, attemptKey: null, termsAccepted: false, preorderId: null, payment: null, reservationExpiresAt: null };
}

export function checkoutReducer(state: CheckoutState, event: CheckoutEvent): CheckoutState {
  switch (event.type) {
    case 'SET_QUANTITY': {
      if (state.step !== 'select') return state;
      const quantity = Number.isSafeInteger(event.quantity) ? Math.max(0, event.quantity) : 0;
      const quantities = { ...state.quantities };
      if (quantity === 0) delete quantities[event.tierId];
      else quantities[event.tierId] = quantity;
      return { ...cartChanged(state), quantities, notice: null };
    }
    case 'SET_PINCODE': {
      const pincode = event.pincode.replace(/\D/g, '').slice(0, 6);
      return { ...state, pincode, serviceability: pincode === state.serviceability?.pincode ? state.serviceability : null };
    }
    case 'SERVICEABILITY_RESULT':
      if (event.result.pincode !== state.pincode) return state;
      return { ...state, serviceability: event.result };
    case 'CONTINUE': {
      if (state.step !== 'select' || selectedItems(state).length === 0) return state;
      const next: CheckoutStep = event.signedIn && event.phoneVerified ? 'address' : 'identify';
      return { ...state, step: next, notice: null };
    }
    case 'IDENTIFIED':
      return state.step === 'identify' ? { ...state, step: 'address', notice: null } : state;
    case 'ADDRESS_SELECTED': {
      if (state.step !== 'address') return state;
      const changed = event.addressId !== state.addressId;
      const base = changed ? cartChanged(state) : state;
      return { ...base, addressId: event.addressId, pincode: event.pincode, step: 'review', notice: null };
    }
    case 'QUOTE_RECEIVED': {
      if (state.step !== 'review') return state;
      const previous = state.quote;
      const totalChanged = previous !== null && previous.totalMinor !== event.quote.totalMinor;
      return {
        ...state,
        quote: event.quote,
        attemptKey: state.attemptKey && !totalChanged ? state.attemptKey : event.attemptKey,
        notice: totalChanged
          ? { tone: 'warning', code: 'TOTAL_MISMATCH', message: 'The total changed. Please check it before paying.' }
          : state.notice,
      };
    }
    case 'SET_TERMS_ACCEPTED':
      return state.step === 'review' ? { ...state, termsAccepted: event.value } : state;
    case 'SET_DISPLAY_CONSENT':
      return { ...state, publicDisplayConsent: event.value };
    case 'PREORDER_CREATED':
      if (state.step !== 'review') return state;
      return {
        ...state,
        step: event.payment ? 'paying' : 'confirming',
        preorderId: event.preorderId,
        payment: event.payment,
        reservationExpiresAt: event.reservationExpiresAt,
        notice: null,
      };
    case 'PAYMENT_SUBMITTED':
      return state.step === 'paying' ? { ...state, step: 'confirming', notice: null } : state;
    case 'PAYMENT_DISMISSED':
      // The reservation stays valid until it expires; retrying reuses the same attempt.
      return state.step === 'paying'
        ? {
            ...state,
            notice: { tone: 'info', message: 'Payment was not completed. Your units are held until the reservation expires.' },
          }
        : state;
    case 'PREORDER_STATUS': {
      const outcome = classifyPreorderStatus(event.status, state.payment === null);
      if (outcome === 'confirmed') return { ...state, step: 'confirmed', finalStatus: event.status, notice: null };
      if (outcome === 'failed') {
        return {
          ...state,
          step: 'failed',
          finalStatus: event.status,
          notice: {
            tone: 'error',
            message:
              event.status === 'EXPIRED'
                ? 'Your reservation expired before payment completed. No money was taken.'
                : 'The payment did not go through. If money left your account, it is refunded automatically.',
          },
        };
      }
      return state;
    }
    case 'API_ERROR':
      return applyApiError(state, event.code, event.message);
    case 'BACK': {
      const back: Partial<Record<CheckoutStep, CheckoutStep>> = {
        identify: 'select',
        address: 'select',
        review: 'address',
        failed: 'review',
      };
      const to = back[state.step];
      if (!to) return state;
      if (state.step === 'failed') {
        return { ...cartChanged(state), step: 'review', finalStatus: null, notice: null };
      }
      return { ...state, step: to, notice: null, termsAccepted: to === 'review' ? state.termsAccepted : false };
    }
    case 'DISMISS_NOTICE':
      return { ...state, notice: null };
    default:
      return state;
  }
}

/** Maps API error codes (Plan 02 §11.5) to the screen that can fix them. */
export function applyApiError(state: CheckoutState, code: string, message: string): CheckoutState {
  const notice = (tone: CheckoutNotice['tone'], text: string): CheckoutNotice => ({ tone, code, message: text });
  switch (code) {
    case 'TOTAL_MISMATCH':
      return {
        ...state,
        step: 'review',
        quote: null,
        termsAccepted: false,
        notice: notice('warning', 'The total changed. Please check the new total before paying.'),
      };
    case 'TERMS_VERSION_MISMATCH':
      return {
        ...cartChanged(state),
        step: 'select',
        notice: notice('warning', 'The batch terms were just updated. Please review them before continuing.'),
      };
    case 'NOT_DELIVERABLE':
      return { ...cartChanged(state), step: 'address', notice: notice('error', "This batch doesn't deliver to that address yet.") };
    case 'SOLD_OUT':
    case 'PER_BUYER_LIMIT_EXCEEDED':
      return { ...cartChanged(state), step: 'select', notice: notice('error', message) };
    case 'BATCH_CLOSED':
    case 'BATCH_NOT_LIVE':
      return { ...cartChanged(state), step: 'closed', notice: notice('info', 'This batch is no longer taking pre-orders.') };
    case 'UNAUTHORIZED':
      return { ...state, step: 'identify', notice: notice('info', 'Please verify your phone number to continue.') };
    case 'SELLER_MEMBER_PURCHASE':
      return { ...state, step: 'closed', notice: notice('info', message) };
    default:
      return { ...state, notice: notice('error', message) };
  }
}

// ---------------------------------------------------------------------------------------------
// Selection helpers
// ---------------------------------------------------------------------------------------------

type BatchForCart = Pick<PublicBatchDto, 'tiers' | 'releasePolicy'>;

/** Chosen lines in tier order, as the API expects them. */
export function selectedItems(state: Pick<CheckoutState, 'quantities'>, tierOrder?: readonly string[]): CheckoutItemInput[] {
  const entries = Object.entries(state.quantities).filter(([, quantity]) => quantity > 0);
  if (tierOrder) entries.sort(([a], [b]) => tierOrder.indexOf(a) - tierOrder.indexOf(b));
  return entries.map(([tierId, quantity]) => ({ tierId, quantity }));
}

export interface CartEstimate {
  itemsSubtotalMinor: number;
  /** Null until a PIN code has been checked. */
  deliveryFeeMinor: number | null;
  /** Items + delivery; null until delivery is known. */
  totalMinor: number | null;
  items: number;
  units: number;
}

/** Client-side estimate from public tier prices (integer paise); the server quote is authoritative. */
export function estimateCart(
  batch: BatchForCart,
  state: Pick<CheckoutState, 'quantities' | 'serviceability'>,
): CartEstimate {
  let itemsSubtotalMinor = 0;
  let items = 0;
  let units = 0;
  for (const tier of batch.tiers) {
    const quantity = state.quantities[tier.id] ?? 0;
    if (quantity <= 0) continue;
    itemsSubtotalMinor += tier.priceMinor * quantity;
    items += quantity;
    units += tier.unitsPerItem * quantity;
  }
  const deliveryFeeMinor =
    state.serviceability && state.serviceability.serviceable ? state.serviceability.deliveryFeeMinor ?? 0 : null;
  return {
    itemsSubtotalMinor,
    deliveryFeeMinor,
    totalMinor: deliveryFeeMinor === null || items === 0 ? null : itemsSubtotalMinor + deliveryFeeMinor,
    items,
    units,
  };
}

export type SelectionProblem =
  | { code: 'NOTHING_SELECTED' }
  | { code: 'SOLD_OUT'; tierId: string }
  | { code: 'TIER_LIMIT'; tierId: string; max: number }
  | { code: 'TIER_STOCK'; tierId: string; max: number }
  | { code: 'PREORDER_CAP'; capMinor: number };

/**
 * Client-side checks mirroring the server (I-9): per-tier buyer limits, sold-out tiers, tier stock
 * and the pre-order total cap on advance batches (₹10,000, Plan 02 §6.4 rule 4).
 */
export function selectionProblems(
  batch: BatchForCart,
  state: Pick<CheckoutState, 'quantities'> & Partial<Pick<CheckoutState, 'serviceability'>>,
): SelectionProblem[] {
  const problems: SelectionProblem[] = [];
  let subtotal = 0;
  let any = false;
  for (const tier of batch.tiers) {
    const quantity = state.quantities[tier.id] ?? 0;
    if (quantity <= 0) continue;
    any = true;
    subtotal += tier.priceMinor * quantity;
    if (tier.soldOut) problems.push({ code: 'SOLD_OUT', tierId: tier.id });
    if (quantity > tier.maxQtyPerBuyer) problems.push({ code: 'TIER_LIMIT', tierId: tier.id, max: tier.maxQtyPerBuyer });
    if (tier.maxItems !== null && quantity > tier.maxItems) problems.push({ code: 'TIER_STOCK', tierId: tier.id, max: tier.maxItems });
  }
  if (!any) problems.push({ code: 'NOTHING_SELECTED' });
  // The cap applies to the pre-order total, delivery included (domain `priceCart`).
  const delivery = state.serviceability?.serviceable ? state.serviceability.deliveryFeeMinor ?? 0 : 0;
  const cap = batch.releasePolicy.maxPreorderTotalMinor;
  if (cap !== null && any && subtotal + delivery > cap) problems.push({ code: 'PREORDER_CAP', capMinor: cap });
  return problems;
}

/** Ready to leave screen 1: something chosen, no problems, PIN serviceable. */
export function canContinueFromSelect(batch: BatchForCart, state: CheckoutState): boolean {
  return selectionProblems(batch, state).length === 0 && state.serviceability?.serviceable === true;
}

/** Ready to create the pre-order: fresh quote, explicit consent, an attempt key. */
export function canPay(state: CheckoutState): boolean {
  return state.step === 'review' && state.quote !== null && state.termsAccepted && state.attemptKey !== null && state.addressId !== null;
}
