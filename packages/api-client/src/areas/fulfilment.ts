import {
  advanceAvailabilitySchema,
  advanceRequestSchema,
  batchStatementSchema,
  bulkShipmentsResultSchema,
  bulkShipmentsSchema,
  buildManifestSchema,
  createAdvanceRequestSchema,
  dispatchManifestSchema,
  grievanceResponseSchema,
  grievanceSchema,
  lockManifestSchema,
  manifestExportSchema,
  payoutSchema,
  platformInvoiceSchema,
  shipmentSchema,
  submitSpendProofSchema,
  taxWithholdingSchema,
  updateShipmentSchema,
  type AdvanceAvailabilityDto,
  type AdvanceRequestDto,
  type BatchStatementDto,
  type BulkShipmentsResult,
  type CursorPaginationQuery,
  type DispatchManifestDto,
  type GrievanceDto,
  type GrievanceListQuery,
  type ManifestExportDto,
  type PayoutDto,
  type PayoutListQuery,
  type PlatformInvoiceDto,
  type ShipmentDto,
  type TaxWithholdingDto,
} from '@hunchlabs/contracts';
import { type BodyOf, type HttpClient, type Paginated, type RequestOptions, seg } from '../core/http.js';

/** Dispatch (Plan 02 §7.1, §11.4): manifests, exports, shipments. Seller routes. */
export function dispatchApi(http: HttpClient) {
  return {
    /** `POST /batches/:batchId/manifest`: builds (or returns) the DRAFT manifest, from IN_PRODUCTION. */
    buildManifest(batchId: string, options?: RequestOptions): Promise<DispatchManifestDto> {
      return http.call(
        {
          method: 'POST',
          path: `/batches/${seg(batchId)}/manifest`,
          body: {},
          tenant: true,
          requestSchema: buildManifestSchema,
          responseSchema: dispatchManifestSchema,
        },
        options,
      );
    },
    /** Current manifest of a batch (assumed: `GET /batches/:batchId/manifest`; 404 when none). */
    manifest(batchId: string, options?: RequestOptions): Promise<DispatchManifestDto> {
      return http.call(
        { method: 'GET', path: `/batches/${seg(batchId)}/manifest`, tenant: true, responseSchema: dispatchManifestSchema },
        options,
      );
    },
    /** `POST /manifests/:manifestId/lock` 🔑: freezes the order set and address snapshots. */
    lockManifest(manifestId: string, body: BodyOf<typeof lockManifestSchema>, options?: RequestOptions): Promise<DispatchManifestDto> {
      return http.call(
        {
          method: 'POST',
          path: `/manifests/${seg(manifestId)}/lock`,
          body,
          tenant: true,
          idempotent: true,
          requestSchema: lockManifestSchema,
          responseSchema: dispatchManifestSchema,
        },
        options,
      );
    },
    /** `GET /manifests/:manifestId/export?format=csv|pdf` ⬆: async export, short-lived URL, audited. */
    requestExport(manifestId: string, format: 'csv' | 'pdf', options?: RequestOptions): Promise<ManifestExportDto> {
      return http.call(
        {
          method: 'GET',
          path: `/manifests/${seg(manifestId)}/export`,
          query: { format },
          tenant: true,
          responseSchema: manifestExportSchema,
        },
        options,
      );
    },
    /** Poll an export (assumed: `GET /manifests/:manifestId/exports/:exportId`). */
    exportStatus(manifestId: string, exportId: string, options?: RequestOptions): Promise<ManifestExportDto> {
      return http.call(
        {
          method: 'GET',
          path: `/manifests/${seg(manifestId)}/exports/${seg(exportId)}`,
          tenant: true,
          responseSchema: manifestExportSchema,
        },
        options,
      );
    },
    /** `POST /manifests/:manifestId/shipments:bulk`: AWB rows (`preorderNumber, carrier, awb, handedOverAt`). */
    bulkShipments(manifestId: string, body: BodyOf<typeof bulkShipmentsSchema>, options?: RequestOptions): Promise<BulkShipmentsResult> {
      return http.call(
        {
          method: 'POST',
          path: `/manifests/${seg(manifestId)}/shipments:bulk`,
          body,
          tenant: true,
          requestSchema: bulkShipmentsSchema,
          responseSchema: bulkShipmentsResultSchema,
        },
        options,
      );
    },
    /** Shipments of a manifest (assumed: `GET /manifests/:manifestId/shipments`). */
    shipments(manifestId: string, query: Partial<CursorPaginationQuery> = {}, options?: RequestOptions): Promise<Paginated<ShipmentDto>> {
      return http.call(
        {
          method: 'GET',
          path: `/manifests/${seg(manifestId)}/shipments`,
          query: { limit: query.limit, cursor: query.cursor },
          tenant: true,
          envelope: 'paginated',
          responseSchema: shipmentSchema,
        },
        options,
      );
    },
    /** `PATCH /shipments/:shipmentId`: manual status, POD upload. */
    updateShipment(shipmentId: string, body: BodyOf<typeof updateShipmentSchema>, options?: RequestOptions): Promise<ShipmentDto> {
      return http.call(
        {
          method: 'PATCH',
          path: `/shipments/${seg(shipmentId)}`,
          body,
          tenant: true,
          requestSchema: updateShipmentSchema,
          responseSchema: shipmentSchema,
        },
        options,
      );
    },
  };
}

/** Seller finance (Plan 02 §6.4–6.6, §11.4): statements, payouts, invoices, withholdings, Tranche A. */
export function financeApi(http: HttpClient) {
  const listQuery = (query: Partial<CursorPaginationQuery>) => ({ limit: query.limit, cursor: query.cursor });
  return {
    /** `GET /batches/:batchId/statement`. */
    statement(batchId: string, options?: RequestOptions): Promise<BatchStatementDto> {
      return http.call(
        { method: 'GET', path: `/batches/${seg(batchId)}/statement`, tenant: true, responseSchema: batchStatementSchema },
        options,
      );
    },
    /** `GET /payouts`. */
    payouts(query: Partial<PayoutListQuery> = {}, options?: RequestOptions): Promise<Paginated<PayoutDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/payouts',
          query: { ...listQuery(query), batchId: query.batchId, status: query.status },
          tenant: true,
          envelope: 'paginated',
          responseSchema: payoutSchema,
        },
        options,
      );
    },
    /** `GET /platform-invoices` (commission invoices issued by HunchLabs to the seller). */
    platformInvoices(query: Partial<CursorPaginationQuery> = {}, options?: RequestOptions): Promise<Paginated<PlatformInvoiceDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/platform-invoices',
          query: listQuery(query),
          tenant: true,
          envelope: 'paginated',
          responseSchema: platformInvoiceSchema,
        },
        options,
      );
    },
    /** `GET /tax-withholdings` (TCS/TDS per period). */
    taxWithholdings(query: Partial<CursorPaginationQuery> = {}, options?: RequestOptions): Promise<Paginated<TaxWithholdingDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/tax-withholdings',
          query: listQuery(query),
          tenant: true,
          envelope: 'paginated',
          responseSchema: taxWithholdingSchema,
        },
        options,
      );
    },
    /** `POST /batches/:batchId/advance-requests` 🔑⬆ (OWNER): Tranche A against a supplier PO. */
    requestAdvance(batchId: string, body: BodyOf<typeof createAdvanceRequestSchema>, options?: RequestOptions): Promise<AdvanceRequestDto> {
      return http.call(
        {
          method: 'POST',
          path: `/batches/${seg(batchId)}/advance-requests`,
          body,
          tenant: true,
          idempotent: true,
          requestSchema: createAdvanceRequestSchema,
          responseSchema: advanceRequestSchema,
        },
        options,
      );
    },
    /** `GET /batches/:batchId/advance-requests` (finance:read): the batch's advance requests, newest first. */
    advanceRequests(batchId: string, options?: RequestOptions): Promise<AdvanceRequestDto[]> {
      return http.call({ method: 'GET', path: `/batches/${seg(batchId)}/advance-requests`, tenant: true }, options);
    },
    /** `GET /batches/:batchId/advance-availability` (finance:read): the whole pre-order shares an advance can release now. */
    advanceAvailability(batchId: string, options?: RequestOptions): Promise<AdvanceAvailabilityDto> {
      return http.call({ method: 'GET', path: `/batches/${seg(batchId)}/advance-availability`, tenant: true, responseSchema: advanceAvailabilitySchema }, options);
    },
    /** `POST /advance-requests/:id/spend-proof`: supplier receipt within 5 business days of release. */
    submitSpendProof(advanceRequestId: string, body: BodyOf<typeof submitSpendProofSchema>, options?: RequestOptions): Promise<AdvanceRequestDto> {
      return http.call(
        {
          method: 'POST',
          path: `/advance-requests/${seg(advanceRequestId)}/spend-proof`,
          body,
          tenant: true,
          requestSchema: submitSpendProofSchema,
          responseSchema: advanceRequestSchema,
        },
        options,
      );
    },
    /** `GET /grievances` (seller side, `grievance:respond`). */
    grievances(query: Partial<GrievanceListQuery> = {}, options?: RequestOptions): Promise<Paginated<GrievanceDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/grievances',
          query: { ...listQuery(query), status: query.status, category: query.category },
          tenant: true,
          envelope: 'paginated',
          responseSchema: grievanceSchema,
        },
        options,
      );
    },
    /** `POST /grievances/:id/responses`. */
    respondToGrievance(grievanceId: string, body: BodyOf<typeof grievanceResponseSchema>, options?: RequestOptions): Promise<GrievanceDto> {
      return http.call(
        {
          method: 'POST',
          path: `/grievances/${seg(grievanceId)}/responses`,
          body,
          tenant: true,
          requestSchema: grievanceResponseSchema,
          responseSchema: grievanceSchema,
        },
        options,
      );
    },
  };
}

export type DispatchApi = ReturnType<typeof dispatchApi>;
export type FinanceApi = ReturnType<typeof financeApi>;
