import { adminApi } from './areas/admin.js';
import { batchesApi } from './areas/batches.js';
import { buyerApi, checkoutApi } from './areas/buyer.js';
import { catalogApi } from './areas/catalog.js';
import { dispatchApi, financeApi } from './areas/fulfilment.js';
import { identityApi } from './areas/identity.js';
import { sellersApi } from './areas/sellers.js';
import { storefrontApi } from './areas/storefront.js';
import { type ApiClientOptions, HttpClient } from './core/http.js';

function buildApi(http: HttpClient) {
  return {
    /** Low-level transport (custom calls, `url()` for links). */
    http,
    /** `/v1/me*` (Plan 01). */
    identity: identityApi(http),
    /** Organisations, seller profile/KYB, payout accounts, agreements (Plan 02 §11.1). */
    sellers: sellersApi(http),
    /** Categories, products, variants, uploads, media (§11.2). */
    catalog: catalogApi(http),
    /** Batches: terms, tiers, zones, preview, lifecycle, progress, pre-orders (§11.3). */
    batches: batchesApi(http),
    /** Manifests, exports, shipments (§11.4). */
    dispatch: dispatchApi(http),
    /** Statements, payouts, invoices, withholdings, Tranche A, seller grievances (§11.4). */
    finance: financeApi(http),
    /** Public, anonymous reads + "notify me" (§11.5). */
    storefront: storefrontApi(http),
    /** Quote, create pre-order, payment callback (§11.5). */
    checkout: checkoutApi(http),
    /** Buyer addresses, own pre-orders, grievances (§11.5). */
    buyer: buyerApi(http),
    /** Platform admin queues and interventions (§11.6). */
    admin: adminApi(http),
    /** Same client bound to another seller organisation (`X-Organisation-Id`). */
    withOrganisation(organisationId: string | null) {
      return buildApi(http.withOrganisation(organisationId));
    },
  };
}

export type HunchLabsApi = ReturnType<typeof buildApi>;

/**
 * Creates the typed HunchLabs API client. Browser: pass `getAccessToken` from the Supabase session
 * and `NEXT_PUBLIC_API_BASE_URL`. Server components: use `API_INTERNAL_BASE_URL` (see
 * {@link resolveApiBaseUrl}) and omit the token for public, cacheable reads.
 */
export function createApiClient(options: ApiClientOptions): HunchLabsApi {
  return buildApi(new HttpClient(options));
}

/**
 * Picks the API origin: server-side prefers `API_INTERNAL_BASE_URL` (Cloud Run URL, no CDN hop),
 * then the public base URL; the browser only ever uses the public one.
 */
export function resolveApiBaseUrl(input: {
  server: boolean;
  internalBaseUrl?: string | undefined;
  publicBaseUrl?: string | undefined;
  fallback?: string | undefined;
}): string {
  const candidates = input.server
    ? [input.internalBaseUrl, input.publicBaseUrl, input.fallback]
    : [input.publicBaseUrl, input.fallback];
  for (const candidate of candidates) {
    if (candidate && candidate.trim()) return candidate.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:4000';
}
