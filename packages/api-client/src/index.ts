/**
 * @hunchlabs/api-client: typed fetch client for the HunchLabs `/v1` API, built on the Zod contracts
 * in `@hunchlabs/contracts` (the API source of truth).
 *
 * Entry points:
 * - `createApiClient({ baseUrl, getAccessToken, organisationId, getDeviceId })` → areas:
 *   `identity`, `sellers`, `catalog`, `batches`, `dispatch`, `finance`, `storefront`, `checkout`,
 *   `buyer`, `admin`, plus `withOrganisation(id)`.
 * - `resolveApiBaseUrl({ server, internalBaseUrl, publicBaseUrl })` for SSR vs browser origins.
 * - `ApiClientError` (+ `isApiClientError`, `hasErrorCode`, `isStepUpRequired`) for error envelopes.
 * - `uploadFile(api.catalog, file, purpose)` for the signed-upload pipeline.
 */
export * from './core/errors.js';
export {
  HttpClient,
  buildQueryString,
  defaultIdempotencyKey,
  listOf,
  seg,
  type ApiClientOptions,
  type BodyOf,
  type CallSpec,
  type DataOf,
  type FetchInitExtras,
  type HttpMethod,
  type Paginated,
  type QueryParams,
  type RequestOptions,
  type ResponseValidationIssue,
  type ResponseValidationMode,
  type SchemaLike,
} from './core/http.js';
export * from './client.js';
export * from './upload.js';
export type { AdminApi, AdminQueueListQuery } from './areas/admin.js';
export type { BatchesApi } from './areas/batches.js';
export type { BuyerApi, CheckoutApi } from './areas/buyer.js';
export type { CatalogApi } from './areas/catalog.js';
export type { DispatchApi, FinanceApi } from './areas/fulfilment.js';
export type { IdentityApi } from './areas/identity.js';
export type { KycCheckKind, SellersApi } from './areas/sellers.js';
export type { StorefrontApi } from './areas/storefront.js';
export {
  isMockPaymentProvider,
  normaliseCheckoutResponse,
  type CheckoutPayment,
  type CreatedPreorderCheckout,
  type PaymentCallbackBody,
  type ProviderPaymentResult,
} from './areas/buyer.js';
