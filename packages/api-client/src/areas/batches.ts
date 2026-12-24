import {
  batchAmendmentSchema,
  batchDetailSchema,
  batchPreviewSchema,
  batchProgressSchema,
  batchSchema,
  batchTermsVersionSchema,
  batchUpdateSchema,
  cancelBatchSchema,
  closeBatchEarlySchema,
  createBatchAmendmentSchema,
  createBatchSchema,
  createBatchUpdateSchema,
  markProductionStartedSchema,
  pauseBatchSchema,
  publishBatchSchema,
  replaceBatchTiersSchema,
  replaceBatchZonesSchema,
  resumeBatchSchema,
  sellerPreorderSchema,
  submitBatchSchema,
  updateBatchTermsSchema,
  type BatchAmendmentDto,
  type BatchDetailDto,
  type BatchDto,
  type BatchListQuery,
  type BatchPreviewDto,
  type BatchProgressDto,
  type BatchTermsVersionDto,
  type BatchUpdateDto,
  type SellerPreorderDto,
  type SellerPreorderListQuery,
} from '@hunchlabs/contracts';
import { type BodyOf, type HttpClient, listOf, type Paginated, type RequestOptions, seg } from '../core/http.js';

/** Batches (Plan 02 §11.3). All routes are seller routes (`X-Organisation-Id`). */
export function batchesApi(http: HttpClient) {
  const batchPath = (batchId: string, suffix = '') => `/batches/${seg(batchId)}${suffix}`;
  return {
    /** `POST /products/:productId/batches`: DRAFT batch + DRAFT terms version. */
    createBatch(productId: string, body: BodyOf<typeof createBatchSchema>, options?: RequestOptions): Promise<BatchDetailDto> {
      return http.call(
        {
          method: 'POST',
          path: `/products/${seg(productId)}/batches`,
          body,
          tenant: true,
          requestSchema: createBatchSchema,
          responseSchema: batchDetailSchema,
        },
        options,
      );
    },
    /** `GET /batches`. */
    batches(query: Partial<BatchListQuery> = {}, options?: RequestOptions): Promise<Paginated<BatchDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/batches',
          query: { limit: query.limit, cursor: query.cursor, status: query.status, productId: query.productId },
          tenant: true,
          envelope: 'paginated',
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `GET /batches/:batchId` (with current and draft terms). */
    batch(batchId: string, options?: RequestOptions): Promise<BatchDetailDto> {
      return http.call({ method: 'GET', path: batchPath(batchId), tenant: true, responseSchema: batchDetailSchema }, options);
    },
    /** `PATCH /batches/:batchId/terms`: edits the DRAFT terms version only. */
    updateTerms(batchId: string, body: BodyOf<typeof updateBatchTermsSchema>, options?: RequestOptions): Promise<BatchTermsVersionDto> {
      return http.call(
        {
          method: 'PATCH',
          path: batchPath(batchId, '/terms'),
          body,
          tenant: true,
          requestSchema: updateBatchTermsSchema,
          responseSchema: batchTermsVersionSchema,
        },
        options,
      );
    },
    /** `PUT /batches/:batchId/tiers`: replaces the whole set (1–5). */
    replaceTiers(batchId: string, body: BodyOf<typeof replaceBatchTiersSchema>, options?: RequestOptions): Promise<BatchTermsVersionDto> {
      return http.call(
        {
          method: 'PUT',
          path: batchPath(batchId, '/tiers'),
          body,
          tenant: true,
          requestSchema: replaceBatchTiersSchema,
          responseSchema: batchTermsVersionSchema,
        },
        options,
      );
    },
    /** `PUT /batches/:batchId/zones`: replaces the whole set; first match wins at checkout. */
    replaceZones(batchId: string, body: BodyOf<typeof replaceBatchZonesSchema>, options?: RequestOptions): Promise<BatchTermsVersionDto> {
      return http.call(
        {
          method: 'PUT',
          path: batchPath(batchId, '/zones'),
          body,
          tenant: true,
          requestSchema: replaceBatchZonesSchema,
          responseSchema: batchTermsVersionSchema,
        },
        options,
      );
    },
    /** `GET /batches/:batchId/preview`: canonical buyer render, net proceeds, submit blockers. */
    preview(batchId: string, options?: RequestOptions): Promise<BatchPreviewDto> {
      return http.call({ method: 'GET', path: batchPath(batchId, '/preview'), tenant: true, responseSchema: batchPreviewSchema }, options);
    },
    /** `POST /batches/:batchId/submit`: opens `ModerationCase(BATCH_TERMS)`. */
    submit(batchId: string, body: BodyOf<typeof submitBatchSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        { method: 'POST', path: batchPath(batchId, '/submit'), body, tenant: true, requestSchema: submitBatchSchema, responseSchema: batchSchema },
        options,
      );
    },
    /** `POST /batches/:batchId/publish` 🔑: APPROVED → SCHEDULED/LIVE, freezes terms. */
    publish(batchId: string, body: BodyOf<typeof publishBatchSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        {
          method: 'POST',
          path: batchPath(batchId, '/publish'),
          body,
          tenant: true,
          idempotent: true,
          requestSchema: publishBatchSchema,
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `POST /batches/:batchId/pause`. */
    pause(batchId: string, body: BodyOf<typeof pauseBatchSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        { method: 'POST', path: batchPath(batchId, '/pause'), body, tenant: true, requestSchema: pauseBatchSchema, responseSchema: batchSchema },
        options,
      );
    },
    /** `POST /batches/:batchId/resume`. */
    resume(batchId: string, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        { method: 'POST', path: batchPath(batchId, '/resume'), body: {}, tenant: true, requestSchema: resumeBatchSchema, responseSchema: batchSchema },
        options,
      );
    },
    /** `POST /batches/:batchId/close-early` 🔑: threshold met, closes 24 h later with buyer notice. */
    closeEarly(batchId: string, body: BodyOf<typeof closeBatchEarlySchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        {
          method: 'POST',
          path: batchPath(batchId, '/close-early'),
          body,
          tenant: true,
          idempotent: true,
          requestSchema: closeBatchEarlySchema,
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `POST /batches/:batchId/amendments` 🔑: cutoff extension or dispatch delay. */
    createAmendment(batchId: string, body: BodyOf<typeof createBatchAmendmentSchema>, options?: RequestOptions): Promise<BatchAmendmentDto> {
      return http.call(
        {
          method: 'POST',
          path: batchPath(batchId, '/amendments'),
          body,
          tenant: true,
          idempotent: true,
          requestSchema: createBatchAmendmentSchema,
          responseSchema: batchAmendmentSchema,
        },
        options,
      );
    },
    /** Amendment history (assumed: `GET /batches/:batchId/amendments`). */
    amendments(batchId: string, options?: RequestOptions): Promise<BatchAmendmentDto[]> {
      return http.call({ method: 'GET', path: batchPath(batchId, '/amendments'), tenant: true }, options);
    },
    /** `POST /batches/:batchId/cancel` 🔑⬆ (OWNER): paid pre-orders are refunded in full. */
    cancel(batchId: string, body: BodyOf<typeof cancelBatchSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        {
          method: 'POST',
          path: batchPath(batchId, '/cancel'),
          body,
          tenant: true,
          idempotent: true,
          requestSchema: cancelBatchSchema,
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `POST /batches/:batchId/production-started` 🔑: FUNDED → IN_PRODUCTION (`batch:manage`). */
    markProductionStarted(batchId: string, body: BodyOf<typeof markProductionStartedSchema>, options?: RequestOptions): Promise<BatchDto> {
      return http.call(
        {
          method: 'POST',
          path: batchPath(batchId, '/production-started'),
          body,
          tenant: true,
          idempotent: true,
          requestSchema: markProductionStartedSchema,
          responseSchema: batchSchema,
        },
        options,
      );
    },
    /** `POST /batches/:batchId/updates`: production update shown to buyers. Deferred: the API does not serve this yet, so callers treat 404/501 as "not available yet". */
    postUpdate(batchId: string, body: BodyOf<typeof createBatchUpdateSchema>, options?: RequestOptions): Promise<BatchUpdateDto> {
      return http.call(
        {
          method: 'POST',
          path: batchPath(batchId, '/updates'),
          body,
          tenant: true,
          requestSchema: createBatchUpdateSchema,
          responseSchema: batchUpdateSchema,
        },
        options,
      );
    },
    /** `GET /batches/:batchId/updates`: posted updates, newest first. Deferred: the API does not serve this yet, so callers treat 404/501 as "not available yet". */
    updates(batchId: string, options?: RequestOptions): Promise<BatchUpdateDto[]> {
      return http.call({ method: 'GET', path: batchPath(batchId, '/updates'), tenant: true, responseSchema: listOf(batchUpdateSchema) }, options);
    },
    /** `GET /batches/:batchId/progress`: counters, by tier/zone/channel. */
    progress(batchId: string, options?: RequestOptions): Promise<BatchProgressDto> {
      return http.call({ method: 'GET', path: batchPath(batchId, '/progress'), tenant: true, responseSchema: batchProgressSchema }, options);
    },
    /** `GET /batches/:batchId/preorders`: masked until LOCKED. Deferred: the API does not serve this yet, so callers treat 404/501 as "not available yet". */
    preorders(batchId: string, query: Partial<SellerPreorderListQuery> = {}, options?: RequestOptions): Promise<Paginated<SellerPreorderDto>> {
      return http.call(
        {
          method: 'GET',
          path: batchPath(batchId, '/preorders'),
          query: { limit: query.limit, cursor: query.cursor, status: query.status, zoneCode: query.zoneCode },
          tenant: true,
          envelope: 'paginated',
          responseSchema: sellerPreorderSchema,
        },
        options,
      );
    },
  };
}

export type BatchesApi = ReturnType<typeof batchesApi>;
