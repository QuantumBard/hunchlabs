import { Body, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { TenantContext } from '@hunchlabs/auth';
import type { ApiEnv } from '@hunchlabs/config';
import {
  type BulkShipmentsInput,
  bulkShipmentsSchema,
  type CreateAdvanceRequestInput,
  createAdvanceRequestSchema,
  type CursorPaginationQuery,
  cursorPaginationQuerySchema,
  type GrievanceListQuery,
  grievanceListQuerySchema,
  grievanceResponseSchema,
  lockManifestSchema,
  manifestExportQuerySchema,
  type MarkProductionStartedInput,
  markProductionStartedSchema,
  type PayoutListQuery,
  payoutListQuerySchema,
  type SubmitSpendProofInput,
  submitSpendProofSchema,
  type UpdateShipmentInput,
  updateShipmentSchema,
} from '@hunchlabs/contracts';
import {
  advanceAvailability,
  batchStatement,
  buildManifest,
  bulkUpdateShipments,
  getGrievance,
  listAdvanceRequests,
  listGrievances,
  listPayouts,
  listPlatformInvoices,
  listTaxWithholdings,
  lockManifest,
  manifestForBatch,
  type MoneyContext,
  renderManifestCsv,
  requestAdvance,
  requestManifestExport,
  respondToGrievance,
  shipmentDto,
  startProduction,
  submitSpendProof,
  updateShipment,
} from '@hunchlabs/money';
import type { Response } from 'express';
import type { z } from 'zod';

import { API_ENV } from '../../../config/api-config.module';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { BatchesService } from '../../batches/services/batches.service';
import { CurrentTenant, Public, RequirePermission, RequireStepUp } from '../../identity/decorators';
import { idempotent, memberActor, money, paged, pageArray, requireIdempotencyKey } from '../money.http';
import { MONEY_CONTEXT } from '../money.providers';

/**
 * Seller fulfilment (Plan 02 §11.3): production start, manifest, AWB upload, shipments. Org from
 * `X-Organisation-Id`. Dispatch delays go through catalog's `POST /batches/:id/amendments`.
 */
@ApiTags('fulfilment')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller()
export class SellerFulfilmentController {
  constructor(
    @Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext,
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly batches: BatchesService,
  ) {}

  /**
   * 🔑 FUNDED → IN_PRODUCTION (`batch:manage`). A pending Tranche A request blocks it (I-6). The
   * manifest can be locked from IN_PRODUCTION on.
   */
  @Post('batches/:batchId/production-started')
  @HttpCode(200)
  @RequirePermission('batch:manage')
  async productionStarted(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(markProductionStartedSchema)) body: MarkProductionStartedInput,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: tenant.userId, operation: 'batch.production_started', key, request: { batchId, body } }, async () => {
      await startProduction(this.ctx, memberActor(tenant, request), batchId, {
        organisationId: tenant.organisationId,
        ...(body.note ? { note: body.note } : {}),
        ...(body.evidenceAssetIds ? { evidenceAssetIds: body.evidenceAssetIds } : {}),
      });
      return this.batches.detail(tenant.organisationId, batchId);
    });
    return envelope(request, data);
  }

  /** Builds (or returns) the DRAFT manifest with the zone packing breakdown (FUNDED / IN_PRODUCTION). */
  @Post('batches/:batchId/manifest')
  @HttpCode(200)
  @RequirePermission('dispatch:manage')
  async build(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => buildManifest(this.ctx, memberActor(tenant, request), tenant.organisationId, batchId)));
  }

  @Get('batches/:batchId/manifest')
  @RequirePermission('dispatch:manage')
  async manifest(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => manifestForBatch(this.ctx, tenant.organisationId, batchId)));
  }

  /** 🔑 Freezes the order set and the address snapshots; creates one shipment per order. */
  @Post('manifests/:manifestId/lock')
  @HttpCode(200)
  @RequirePermission('dispatch:manage')
  async lock(
    @CurrentTenant() tenant: TenantContext,
    @Param('manifestId', ParseUUIDPipe) manifestId: string,
    @Body(new ZodValidationPipe(lockManifestSchema)) body: { confirm: true },
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: tenant.userId, operation: 'manifest.lock', key, request: { manifestId, body } }, () =>
      lockManifest(this.ctx, memberActor(tenant, request), tenant.organisationId, manifestId),
    );
    return envelope(request, data);
  }

  /** ⬆ Short-lived signed CSV link; addresses unmasked only after lock (audited). */
  @Get('manifests/:manifestId/export')
  @RequirePermission('dispatch:export')
  @RequireStepUp('EXPORT_MANIFEST_PII')
  async export(
    @CurrentTenant() tenant: TenantContext,
    @Param('manifestId', ParseUUIDPipe) manifestId: string,
    @Query(new ZodValidationPipe(manifestExportQuerySchema)) query: { format: 'csv' | 'pdf' },
    @Req() request: ApiRequest,
  ) {
    const manifest = await this.ctx.db.dispatchManifest.findUnique({ where: { id: manifestId }, select: { status: true, organisationId: true } });
    if (!manifest || manifest.organisationId !== tenant.organisationId) throw new NotFoundException();
    const includePii = manifest.status !== 'DRAFT' && tenant.permissions.includes('preorder:read_pii');
    return envelope(
      request,
      await money(() =>
        requestManifestExport(this.ctx, memberActor(tenant, request), tenant.organisationId, manifestId, {
          format: query.format,
          includePii,
          downloadBaseUrl: this.downloadBase(),
        }),
      ),
    );
  }

  /** Re-issues the link of a recent export (same expiry) for polling clients. */
  @Get('manifests/:manifestId/exports/:exportId')
  @RequirePermission('dispatch:export')
  async exportStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param('manifestId', ParseUUIDPipe) manifestId: string,
    @Param('exportId', ParseUUIDPipe) exportId: string,
    @Req() request: ApiRequest,
  ) {
    const row = await this.ctx.db.auditLog.findFirst({
      where: { resourceType: 'DispatchManifest', resourceId: manifestId, organisationId: tenant.organisationId, action: { in: ['manifest.exported', 'manifest.exported_pii'] }, metadata: { path: ['exportId'], equals: exportId } },
    });
    if (!row) throw new NotFoundException();
    const meta = row.metadata as { expiresAt?: string; includePii?: boolean };
    const expiresAt = meta.expiresAt ? new Date(meta.expiresAt) : this.ctx.now();
    const ttl = Math.floor((expiresAt.getTime() - this.ctx.now().getTime()) / 1000);
    if (ttl <= 0) return envelope(request, { exportId, status: 'FAILED' as const, downloadUrl: null, expiresAt: expiresAt.toISOString() });
    const { token } = this.ctx.downloadTokens.issue({ m: manifestId, o: tenant.organisationId, p: meta.includePii ? 1 : 0, e: exportId, a: row.actorId ?? 'system' }, ttl, this.ctx.now());
    return envelope(request, { exportId, status: 'READY' as const, downloadUrl: `${this.downloadBase()}/${encodeURIComponent(token)}`, expiresAt: expiresAt.toISOString() });
  }

  /** Signed download (the token is the credential; 15 min). */
  @Get('manifest-exports/:token')
  @Public()
  async download(@Param('token') token: string, @Res() response: Response): Promise<void> {
    const file = await money(() => renderManifestCsv(this.ctx, token));
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="${file.filename.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
    response.setHeader('Cache-Control', 'no-store');
    response.send(file.csv);
  }

  /** AWB rows (`preorderNumber, carrier, awb, handedOverAt`); row-level errors, re-uploads are harmless. */
  @Post('manifests/:manifestId/shipments:bulk')
  @HttpCode(200)
  @RequirePermission('dispatch:manage')
  async bulk(
    @CurrentTenant() tenant: TenantContext,
    @Param('manifestId', ParseUUIDPipe) manifestId: string,
    @Body(new ZodValidationPipe(bulkShipmentsSchema)) body: BulkShipmentsInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.bulkRows(tenant, manifestId, body, request));
  }

  /** Alias without the `:bulk` suffix for HTTP clients that reject colons in paths. */
  @Post('manifests/:manifestId/shipments/bulk')
  @HttpCode(200)
  @RequirePermission('dispatch:manage')
  async bulkAlias(
    @CurrentTenant() tenant: TenantContext,
    @Param('manifestId', ParseUUIDPipe) manifestId: string,
    @Body(new ZodValidationPipe(bulkShipmentsSchema)) body: BulkShipmentsInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.bulkRows(tenant, manifestId, body, request));
  }

  private bulkRows(tenant: TenantContext, manifestId: string, body: BulkShipmentsInput, request: ApiRequest) {
    return money(() =>
      bulkUpdateShipments(
        this.ctx,
        memberActor(tenant, request),
        tenant.organisationId,
        manifestId,
        body.rows.map((row) => ({
          preorderNumber: row.preorderNumber,
          carrier: row.carrier,
          awb: row.awb,
          handedOverAt: new Date(row.handedOverAt),
          ...(row.trackingUrl ? { trackingUrl: row.trackingUrl } : {}),
        })),
      ),
    );
  }

  @Get('manifests/:manifestId/shipments')
  @RequirePermission('dispatch:manage')
  async shipments(
    @CurrentTenant() tenant: TenantContext,
    @Param('manifestId', ParseUUIDPipe) manifestId: string,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema)) query: CursorPaginationQuery,
    @Req() request: ApiRequest,
  ) {
    const manifest = await this.ctx.db.dispatchManifest.findUnique({ where: { id: manifestId }, select: { organisationId: true } });
    if (!manifest || manifest.organisationId !== tenant.organisationId) throw new NotFoundException();
    const rows = await this.ctx.db.shipment.findMany({
      where: { manifestId, ...(query.cursor ? { id: { gt: query.cursor } } : {}) },
      include: { preorder: { select: { number: true } } },
      orderBy: { id: 'asc' },
      take: query.limit + 1,
    });
    const items = rows.slice(0, query.limit).map(shipmentDto);
    return paged(request, { items, nextCursor: rows.length > query.limit ? (items[items.length - 1]?.id ?? null) : null }, query.limit);
  }

  /** Manual status / POD (seller-settable states only). */
  @Patch('shipments/:shipmentId')
  @RequirePermission('dispatch:manage')
  async patchShipment(
    @CurrentTenant() tenant: TenantContext,
    @Param('shipmentId', ParseUUIDPipe) shipmentId: string,
    @Body(new ZodValidationPipe(updateShipmentSchema)) body: UpdateShipmentInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await money(() =>
        updateShipment(this.ctx, memberActor(tenant, request), tenant.organisationId, shipmentId, {
          ...(body.status ? { status: body.status } : {}),
          ...(body.carrier ? { carrier: body.carrier } : {}),
          ...(body.awb ? { awb: body.awb } : {}),
          ...(body.trackingUrl !== undefined ? { trackingUrl: body.trackingUrl } : {}),
          ...(body.handedOverAt ? { handedOverAt: new Date(body.handedOverAt) } : {}),
          ...(body.deliveredAt ? { deliveredAt: new Date(body.deliveredAt) } : {}),
          ...(body.podAssetId ? { podAssetId: body.podAssetId } : {}),
        }),
      ),
    );
  }

  private downloadBase(): string {
    return `${this.env.API_BASE_URL.replace(/\/+$/, '')}/v1/manifest-exports`;
  }
}

/** Seller finance (Plan 02 §11.4): statements, payouts, invoices, withholdings, Tranche A requests. */
@ApiTags('finance')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller()
export class SellerFinanceController {
  constructor(@Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext) {}

  @Get('batches/:batchId/statement')
  @RequirePermission('finance:read')
  async statement(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => batchStatement(this.ctx, tenant.organisationId, batchId)));
  }

  @Get('payouts')
  @RequirePermission('finance:read')
  async payouts(@CurrentTenant() tenant: TenantContext, @Query(new ZodValidationPipe(payoutListQuerySchema)) query: PayoutListQuery, @Req() request: ApiRequest) {
    const result = await money(() =>
      listPayouts(this.ctx, {
        organisationId: tenant.organisationId,
        limit: query.limit,
        ...(query.cursor ? { cursor: query.cursor } : {}),
        ...(query.batchId ? { batchId: query.batchId } : {}),
        ...(query.status ? { status: query.status } : {}),
      }),
    );
    return paged(request, result, query.limit);
  }

  @Get('platform-invoices')
  @RequirePermission('finance:read')
  async invoices(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema)) query: CursorPaginationQuery,
    @Req() request: ApiRequest,
  ) {
    const items = await money(() => listPlatformInvoices(this.ctx, tenant.organisationId));
    return paged(request, pageArray(items, query), query.limit);
  }

  @Get('tax-withholdings')
  @RequirePermission('finance:read')
  async withholdings(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema)) query: CursorPaginationQuery,
    @Req() request: ApiRequest,
  ) {
    const items = await money(() => listTaxWithholdings(this.ctx, tenant.organisationId));
    return paged(request, pageArray(items, query), query.limit);
  }

  /** Whole pre-order shares a production advance can release now (§6.4); the seller form previews a request with them. */
  @Get('batches/:batchId/advance-availability')
  @RequirePermission('finance:read')
  async advanceAvailability(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => advanceAvailability(this.ctx, tenant.organisationId, batchId)));
  }

  @Get('batches/:batchId/advance-requests')
  @RequirePermission('finance:read')
  async advanceRequests(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => listAdvanceRequests(this.ctx, tenant.organisationId, batchId)));
  }

  /** 🔑⬆ OWNER only: Tranche A against a supplier PO (Finance verifies the PO, a second staff member approves). */
  @Post('batches/:batchId/advance-requests')
  @HttpCode(201)
  @RequirePermission('finance:read')
  @RequireStepUp()
  async createAdvance(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(createAdvanceRequestSchema)) body: CreateAdvanceRequestInput,
    @Req() request: ApiRequest,
  ) {
    if (tenant.role !== 'OWNER') throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Only the workspace owner can request a production advance.' });
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: tenant.userId, operation: 'advance.request', key, request: { batchId, body } }, async () => {
      const payoutId = await requestAdvance(this.ctx, memberActor(tenant, request), tenant.organisationId, batchId, {
        supplierName: body.supplierName,
        supplierGstin: body.supplierGstin,
        poAmountMinor: BigInt(body.poAmountMinor),
        requestedAmountMinor: BigInt(body.requestedAmountMinor),
        poAssetIds: body.poAssetIds,
        expectedSupplyDate: new Date(body.expectedSupplyDate),
      });
      const list = await listAdvanceRequests(this.ctx, tenant.organisationId, batchId);
      return list.find((a) => a.id === payoutId || a.payoutId === payoutId) ?? list[0];
    });
    return envelope(request, data);
  }

  /** Supplier receipt within 5 business days of the advance (else the batch's Tranche B is frozen). */
  @Post('advance-requests/:advanceRequestId/spend-proof')
  @HttpCode(200)
  @RequirePermission('finance:read')
  async spendProof(
    @CurrentTenant() tenant: TenantContext,
    @Param('advanceRequestId', ParseUUIDPipe) advanceRequestId: string,
    @Body(new ZodValidationPipe(submitSpendProofSchema)) body: SubmitSpendProofInput,
    @Req() request: ApiRequest,
  ) {
    if (tenant.role !== 'OWNER' && tenant.role !== 'ADMIN') throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Only an owner or admin can submit spend proof.' });
    const payout = await this.ctx.db.payout.findUnique({ where: { id: advanceRequestId }, select: { batchId: true, organisationId: true } });
    if (!payout || payout.organisationId !== tenant.organisationId) throw new NotFoundException();
    await money(() =>
      submitSpendProof(this.ctx, memberActor(tenant, request), tenant.organisationId, advanceRequestId, {
        receiptAssetIds: body.receiptAssetIds,
        paidAmountMinor: BigInt(body.paidAmountMinor),
        paidAt: new Date(body.paidAt),
        ...(body.bankReference ? { bankReference: body.bankReference } : {}),
      }),
    );
    const list = await money(() => listAdvanceRequests(this.ctx, tenant.organisationId, payout.batchId));
    return envelope(request, list.find((a) => a.id === advanceRequestId || a.payoutId === advanceRequestId) ?? null);
  }

  // ------------------------------------------------------------------ seller grievances

  @Get('grievances')
  @RequirePermission('grievance:respond')
  async grievances(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(grievanceListQuerySchema)) query: GrievanceListQuery,
    @Req() request: ApiRequest,
  ) {
    const result = await money(() =>
      listGrievances(this.ctx, { organisationId: tenant.organisationId }, {
        limit: query.limit,
        ...(query.cursor ? { cursor: query.cursor } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
      }),
    );
    return paged(request, result, query.limit);
  }

  @Get('grievances/:grievanceId')
  @RequirePermission('grievance:respond')
  async grievance(@CurrentTenant() tenant: TenantContext, @Param('grievanceId', ParseUUIDPipe) grievanceId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => getGrievance(this.ctx, grievanceId, { organisationId: tenant.organisationId })));
  }

  @Post('grievances/:grievanceId/responses')
  @HttpCode(201)
  @RequirePermission('grievance:respond')
  async respond(
    @CurrentTenant() tenant: TenantContext,
    @Param('grievanceId', ParseUUIDPipe) grievanceId: string,
    @Body(new ZodValidationPipe(grievanceResponseSchema)) body: z.infer<typeof grievanceResponseSchema>,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await money(() =>
        respondToGrievance(this.ctx, memberActor(tenant, request), grievanceId, 'SELLER', { body: body.body, evidenceAssetIds: body.evidenceAssetIds }, { organisationId: tenant.organisationId }),
      ),
    );
  }
}
