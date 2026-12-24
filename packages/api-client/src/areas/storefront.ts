import {
  interestRegistrationSchema,
  publicBatchCardSchema,
  publicBrandSchema,
  publicProductSchema,
  registerInterestSchema,
  sellerTrackRecordSchema,
  serviceabilitySchema,
  shareCodeResolutionSchema,
  type InterestRegistrationDto,
  type PublicBatchCardDto,
  type PublicBatchListQuery,
  type PublicBrandDto,
  type PublicProductDto,
  type SellerTrackRecordDto,
  type ServiceabilityDto,
  type ShareCodeResolutionDto,
} from '@hunchlabs/contracts';
import { type BodyOf, type HttpClient, type Paginated, type RequestOptions, seg } from '../core/http.js';

/**
 * Public storefront (Plan 02 §11.5). Reads are anonymous (no Authorization header) so they can be
 * cached by ISR/CDN; pass `fetchInit: { next: { revalidate, tags } }` from server components.
 */
export function storefrontApi(http: HttpClient) {
  const anon = (options?: RequestOptions): RequestOptions => ({ ...options, anonymous: true });
  return {
    /** `GET /public/batches?category=&status=live&cursor=` (discovery). */
    batches(query: Partial<PublicBatchListQuery> = {}, options?: RequestOptions): Promise<Paginated<PublicBatchCardDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/public/batches',
          query: { limit: query.limit, cursor: query.cursor, category: query.category, status: query.status },
          envelope: 'paginated',
          responseSchema: publicBatchCardSchema,
        },
        anon(options),
      );
    },
    /** `GET /public/b/:publicCode`: share-code resolution with the full public batch DTO. */
    batchByCode(publicCode: string, options?: RequestOptions): Promise<ShareCodeResolutionDto> {
      return http.call(
        { method: 'GET', path: `/public/b/${seg(publicCode)}`, responseSchema: shareCodeResolutionSchema },
        anon(options),
      );
    },
    /** `GET /public/brands/:orgSlug`. */
    brand(orgSlug: string, options?: RequestOptions): Promise<PublicBrandDto> {
      return http.call({ method: 'GET', path: `/public/brands/${seg(orgSlug)}`, responseSchema: publicBrandSchema }, anon(options));
    },
    /** `GET /public/brands/:orgSlug/products/:productSlug`. */
    product(orgSlug: string, productSlug: string, options?: RequestOptions): Promise<PublicProductDto> {
      return http.call(
        {
          method: 'GET',
          path: `/public/brands/${seg(orgSlug)}/products/${seg(productSlug)}`,
          responseSchema: publicProductSchema,
        },
        anon(options),
      );
    },
    /** `GET /public/brands/:orgSlug/track-record` (Plan 03 G4/G11). */
    trackRecord(orgSlug: string, options?: RequestOptions): Promise<SellerTrackRecordDto> {
      return http.call(
        { method: 'GET', path: `/public/brands/${seg(orgSlug)}/track-record`, responseSchema: sellerTrackRecordSchema },
        anon(options),
      );
    },
    /** `GET /public/batches/:batchId/serviceability?pincode=`: zone, delivery fee, delivery window. */
    serviceability(batchId: string, pincode: string, options?: RequestOptions): Promise<ServiceabilityDto> {
      return http.call(
        {
          method: 'GET',
          path: `/public/batches/${seg(batchId)}/serviceability`,
          query: { pincode },
          responseSchema: serviceabilitySchema,
        },
        anon(options),
      );
    },
    /**
     * `POST /public/batches/:batchId/interest` ("notify me", Plan 03 G5). Sends the session token
     * when signed in; anonymous visitors include one contact. Never counted as demand.
     */
    registerBatchInterest(batchId: string, body: BodyOf<typeof registerInterestSchema>, options?: RequestOptions): Promise<InterestRegistrationDto> {
      return http.call(
        {
          method: 'POST',
          path: `/public/batches/${seg(batchId)}/interest`,
          body,
          requestSchema: registerInterestSchema,
          responseSchema: interestRegistrationSchema,
        },
        options,
      );
    },
    /** `DELETE /public/batches/:batchId/interest`. */
    withdrawBatchInterest(batchId: string, options?: RequestOptions): Promise<void> {
      return http.call({ method: 'DELETE', path: `/public/batches/${seg(batchId)}/interest`, envelope: 'none' }, options);
    },
    /** `POST /public/products/:productId/interest` ("notify me about the next batch"). */
    registerProductInterest(productId: string, body: BodyOf<typeof registerInterestSchema>, options?: RequestOptions): Promise<InterestRegistrationDto> {
      return http.call(
        {
          method: 'POST',
          path: `/public/products/${seg(productId)}/interest`,
          body,
          requestSchema: registerInterestSchema,
          responseSchema: interestRegistrationSchema,
        },
        options,
      );
    },
    /** `DELETE /public/products/:productId/interest`. */
    withdrawProductInterest(productId: string, options?: RequestOptions): Promise<void> {
      return http.call({ method: 'DELETE', path: `/public/products/${seg(productId)}/interest`, envelope: 'none' }, options);
    },
  };
}

export type StorefrontApi = ReturnType<typeof storefrontApi>;
