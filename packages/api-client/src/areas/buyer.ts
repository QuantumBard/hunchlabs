import {
  addressSchema,
  amendmentResponseSchema,
  buyerPreorderSchema,
  buyerPreorderSummarySchema,
  cancelPreorderSchema,
  checkoutQuoteRequestSchema,
  checkoutQuoteSchema,
  confirmDeliverySchema,
  createAddressSchema,
  createGrievanceSchema,
  createPreorderCheckoutSchema,
  createReviewSchema,
  grievanceSchema,
  paymentStatusResponseSchema,
  preorderDocumentsSchema,
  updateAddressSchema,
  type AddressDto,
  type BuyerPreorderDto,
  type BuyerPreorderListQuery,
  type BuyerPreorderSummaryDto,
  type CheckoutQuoteDto,
  type CursorPaginationQuery,
  type GrievanceDto,
  type PaymentStatusResponse,
  type PreorderDocumentsDto,
} from '@hunchlabs/contracts';
import { type BodyOf, type HttpClient, type Paginated, type RequestOptions, seg } from '../core/http.js';

/**
 * Provider checkout payload, normalised. The contract calls it `providerCheckout`; the money module
 * may answer with a slimmer `payment` object (`provider, providerOrderId, amountMinor, currency,
 * keyId?`). Both shapes map here.
 */
export interface CheckoutPayment {
  /** `razorpay`, `payu`, `cashfree`, `fake`/`mock` (local mock adapter). */
  provider: string;
  providerOrderId: string;
  amountMinor: number;
  currency: string;
  keyId: string | null;
  description: string | null;
  receipt: string | null;
  prefill: { contactE164?: string; email?: string };
  expiresAt: string | null;
}

export interface CreatedPreorderCheckout {
  preorder: BuyerPreorderDto;
  /** Null for RESERVE_THEN_PAY batches (payment is requested after the goal is met). */
  payment: CheckoutPayment | null;
  reservationExpiresAt: string | null;
}

/** Signed result handed back by a provider widget (or the mock adapter) for the callback. */
export interface ProviderPaymentResult {
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
}

export interface PaymentCallbackBody extends ProviderPaymentResult {
  provider: string;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Maps either response shape of `POST /checkout/preorders` to {@link CreatedPreorderCheckout}. */
export function normaliseCheckoutResponse(raw: unknown): CreatedPreorderCheckout {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const source = (record['providerCheckout'] ?? record['payment'] ?? null) as Record<string, unknown> | null;
  let payment: CheckoutPayment | null = null;
  if (source && typeof source === 'object' && str(source['providerOrderId'])) {
    const prefill = source['prefill'] && typeof source['prefill'] === 'object' ? (source['prefill'] as Record<string, unknown>) : {};
    payment = {
      provider: str(source['provider']) ?? 'fake',
      providerOrderId: str(source['providerOrderId']) ?? '',
      amountMinor: typeof source['amountMinor'] === 'number' ? source['amountMinor'] : 0,
      currency: str(source['currency']) ?? 'INR',
      keyId: str(source['keyId']),
      description: str(source['description']),
      receipt: str(source['receipt']),
      prefill: {
        ...(str(prefill['contactE164']) ? { contactE164: str(prefill['contactE164']) as string } : {}),
        ...(str(prefill['email']) ? { email: str(prefill['email']) as string } : {}),
      },
      expiresAt: str(source['expiresAt']),
    };
  }
  return {
    preorder: record['preorder'] as BuyerPreorderDto,
    payment,
    reservationExpiresAt: str(record['reservationExpiresAt']) ?? payment?.expiresAt ?? null,
  };
}

/** True for the local mock payment adapter (`PAYMENT_PROVIDER=mock`). */
export function isMockPaymentProvider(provider: string): boolean {
  return provider === 'fake' || provider === 'mock';
}

/** Checkout (Plan 02 §11.5, Plan 03 G23). Buyer must be signed in with a verified phone. */
export function checkoutApi(http: HttpClient) {
  return {
    /** `POST /checkout/quote`: prices the cart without reserving; fills `confirmTotalMinor`. */
    quote(body: BodyOf<typeof checkoutQuoteRequestSchema>, options?: RequestOptions): Promise<CheckoutQuoteDto> {
      return http.call(
        {
          method: 'POST',
          path: '/checkout/quote',
          body,
          requestSchema: checkoutQuoteRequestSchema,
          responseSchema: checkoutQuoteSchema,
        },
        options,
      );
    },
    /** `POST /checkout/preorders` 🔑: reserves units for 15 minutes, returns the provider checkout. */
    async createPreorder(body: BodyOf<typeof createPreorderCheckoutSchema>, options?: RequestOptions): Promise<CreatedPreorderCheckout> {
      const raw = await http.call<unknown>(
        {
          method: 'POST',
          path: '/checkout/preorders',
          body,
          idempotent: true,
          requestSchema: createPreorderCheckoutSchema,
        },
        options,
      );
      return normaliseCheckoutResponse(raw);
    },
    /**
     * `POST /checkout/preorders/:id/payment-callback`: advisory; the webhook is the source of truth.
     * Not validated client-side because the provider id may be the mock adapter's.
     */
    paymentCallback(preorderId: string, body: PaymentCallbackBody, options?: RequestOptions): Promise<PaymentStatusResponse> {
      return http.call(
        {
          method: 'POST',
          path: `/checkout/preorders/${seg(preorderId)}/payment-callback`,
          body,
          responseSchema: paymentStatusResponseSchema,
        },
        options,
      );
    },
    /**
     * Local mock adapter only (`PAYMENT_PROVIDER=mock`, never in hosted envs):
     * `POST /dev/mock-payments/:providerOrderId/complete`. Pushes the signed webhook through the
     * normal pipeline and returns the triple to post to {@link paymentCallback}.
     */
    async completeMockPayment(
      providerOrderId: string,
      outcome: 'success' | 'failure',
      options?: RequestOptions,
    ): Promise<ProviderPaymentResult> {
      const raw = await http.call<unknown>(
        { method: 'POST', path: `/dev/mock-payments/${seg(providerOrderId)}/complete`, body: { outcome }, envelope: 'none' },
        options,
      );
      const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const data = record['data'] && typeof record['data'] === 'object' ? (record['data'] as Record<string, unknown>) : record;
      return {
        providerOrderId: str(data['providerOrderId']) ?? providerOrderId,
        providerPaymentId: str(data['providerPaymentId']) ?? '',
        signature: str(data['signature']) ?? '',
      };
    },
  };
}

/** Buyer area (Plan 02 §11.5): addresses, own pre-orders, grievances. */
export function buyerApi(http: HttpClient) {
  const preorderPath = (id: string, suffix = '') => `/me/preorders/${seg(id)}${suffix}`;
  return {
    /** `GET /me/addresses`. */
    addresses(options?: RequestOptions): Promise<AddressDto[]> {
      return http.call({ method: 'GET', path: '/me/addresses' }, options);
    },
    /** `POST /me/addresses`. */
    createAddress(body: BodyOf<typeof createAddressSchema>, options?: RequestOptions): Promise<AddressDto> {
      return http.call(
        { method: 'POST', path: '/me/addresses', body, requestSchema: createAddressSchema, responseSchema: addressSchema },
        options,
      );
    },
    /** `PATCH /me/addresses/:addressId`. */
    updateAddress(addressId: string, body: BodyOf<typeof updateAddressSchema>, options?: RequestOptions): Promise<AddressDto> {
      return http.call(
        {
          method: 'PATCH',
          path: `/me/addresses/${seg(addressId)}`,
          body,
          requestSchema: updateAddressSchema,
          responseSchema: addressSchema,
        },
        options,
      );
    },
    /** `DELETE /me/addresses/:addressId`. */
    deleteAddress(addressId: string, options?: RequestOptions): Promise<void> {
      return http.call({ method: 'DELETE', path: `/me/addresses/${seg(addressId)}`, envelope: 'none' }, options);
    },

    /** `GET /me/preorders`. */
    preorders(query: Partial<BuyerPreorderListQuery> = {}, options?: RequestOptions): Promise<Paginated<BuyerPreorderSummaryDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/me/preorders',
          query: { limit: query.limit, cursor: query.cursor, status: query.status },
          envelope: 'paginated',
          responseSchema: buyerPreorderSummarySchema,
        },
        options,
      );
    },
    /** `GET /me/preorders/:id`: timeline, refunds with ARN, tracking. */
    preorder(preorderId: string, options?: RequestOptions): Promise<BuyerPreorderDto> {
      return http.call({ method: 'GET', path: preorderPath(preorderId), responseSchema: buyerPreorderSchema }, options);
    },
    /** `POST /me/preorders/:id/cancel` 🔑: full refund, no fee, only before the batch closes. */
    cancelPreorder(preorderId: string, body: BodyOf<typeof cancelPreorderSchema>, options?: RequestOptions): Promise<BuyerPreorderDto> {
      return http.call(
        {
          method: 'POST',
          path: preorderPath(preorderId, '/cancel'),
          body,
          idempotent: true,
          requestSchema: cancelPreorderSchema,
          responseSchema: buyerPreorderSchema,
        },
        options,
      );
    },
    /** `POST /me/preorders/:id/amendment-response`: CONTINUE or REFUND for a delay/extension. */
    respondToAmendment(preorderId: string, body: BodyOf<typeof amendmentResponseSchema>, options?: RequestOptions): Promise<BuyerPreorderDto> {
      return http.call(
        {
          method: 'POST',
          path: preorderPath(preorderId, '/amendment-response'),
          body,
          requestSchema: amendmentResponseSchema,
          responseSchema: buyerPreorderSchema,
        },
        options,
      );
    },
    /** `POST /me/preorders/:id/confirm-delivery`. */
    confirmDelivery(preorderId: string, body: BodyOf<typeof confirmDeliverySchema>, options?: RequestOptions): Promise<BuyerPreorderDto> {
      return http.call(
        {
          method: 'POST',
          path: preorderPath(preorderId, '/confirm-delivery'),
          body,
          requestSchema: confirmDeliverySchema,
          responseSchema: buyerPreorderSchema,
        },
        options,
      );
    },
    /** `GET /me/preorders/:id/documents`: receipt, invoice, refund voucher. */
    documents(preorderId: string, options?: RequestOptions): Promise<PreorderDocumentsDto> {
      return http.call({ method: 'GET', path: preorderPath(preorderId, '/documents'), responseSchema: preorderDocumentsSchema }, options);
    },
    /** `POST /me/preorders/:id/review` (Phase 2, G21): moderated, separate publish consent. */
    review(preorderId: string, body: BodyOf<typeof createReviewSchema>, options?: RequestOptions): Promise<unknown> {
      return http.call(
        { method: 'POST', path: preorderPath(preorderId, '/review'), body, requestSchema: createReviewSchema },
        options,
      );
    },

    /** `POST /me/grievances`: returns the ticket number at once (CP E-Com Rules). */
    createGrievance(body: BodyOf<typeof createGrievanceSchema>, options?: RequestOptions): Promise<GrievanceDto> {
      return http.call(
        { method: 'POST', path: '/me/grievances', body, requestSchema: createGrievanceSchema, responseSchema: grievanceSchema },
        options,
      );
    },
    /** The buyer's grievances (assumed: `GET /me/grievances`). */
    grievances(query: Partial<CursorPaginationQuery> = {}, options?: RequestOptions): Promise<Paginated<GrievanceDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/me/grievances',
          query: { limit: query.limit, cursor: query.cursor },
          envelope: 'paginated',
          responseSchema: grievanceSchema,
        },
        options,
      );
    },
  };
}

export type CheckoutApi = ReturnType<typeof checkoutApi>;
export type BuyerApi = ReturnType<typeof buyerApi>;
