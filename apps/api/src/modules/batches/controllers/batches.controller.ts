import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { TenantContext } from '@hunchlabs/auth';
import {
  type BatchListQuery,
  batchListQuerySchema,
  type CancelBatchInput,
  cancelBatchSchema,
  type CreateBatchAmendmentInput,
  createBatchAmendmentSchema,
  type CreateBatchInput,
  createBatchSchema,
  closeBatchEarlySchema,
  type PauseBatchInput,
  pauseBatchSchema,
  type PublishBatchInput,
  publishBatchSchema,
  type ReplaceBatchTiersInput,
  replaceBatchTiersSchema,
  type ReplaceBatchZonesInput,
  replaceBatchZonesSchema,
  resumeBatchSchema,
  type SubmitBatchInput,
  submitBatchSchema,
  type UpdateBatchTermsInput,
  updateBatchTermsSchema,
} from '@hunchlabs/contracts';
import type { Response } from 'express';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentTenant, RequirePermission, RequireStepUp } from '../../identity/decorators';
import { paginated, requestIdOf, requireIdempotencyKey } from '../../sellers/shared/http';
import { IdempotencyService } from '../../sellers/shared/idempotency.service';
import { BatchLifecycleService } from '../services/batch-lifecycle.service';
import { BatchesService } from '../services/batches.service';

/** `POST /v1/products/:productId/batches` (Plan 02 §11.3). */
@ApiTags('batches')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller('products/:productId/batches')
export class ProductBatchesController {
  constructor(private readonly batches: BatchesService) {}

  @Post()
  @RequirePermission('batch:write')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(createBatchSchema)) input: CreateBatchInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.batches.create(tenant, productId, input, requestIdOf(request)));
  }
}

/** `/v1/batches*` (Plan 02 §11.3); organisation from `X-Organisation-Id`. 🔑 = Idempotency-Key. */
@ApiTags('batches')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller('batches')
export class BatchesController {
  constructor(
    private readonly batches: BatchesService,
    private readonly lifecycle: BatchLifecycleService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @RequirePermission('batch:read')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(batchListQuerySchema)) query: BatchListQuery,
    @Req() request: ApiRequest,
  ) {
    const { data, page } = await this.batches.list(tenant.organisationId, query);
    return paginated(request, data, page);
  }

  @Get(':batchId')
  @RequirePermission('batch:read')
  async get(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.batches.detail(tenant.organisationId, batchId));
  }

  @Patch(':batchId/terms')
  @RequirePermission('batch:write')
  async updateTerms(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(updateBatchTermsSchema)) input: UpdateBatchTermsInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.batches.updateTerms(tenant, batchId, input, requestIdOf(request)));
  }

  @Put(':batchId/tiers')
  @RequirePermission('batch:write')
  async replaceTiers(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(replaceBatchTiersSchema)) input: ReplaceBatchTiersInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.batches.replaceTiers(tenant, batchId, input, requestIdOf(request)));
  }

  @Put(':batchId/zones')
  @RequirePermission('batch:write')
  async replaceZones(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(replaceBatchZonesSchema)) input: ReplaceBatchZonesInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.batches.replaceZones(tenant, batchId, input, requestIdOf(request)));
  }

  /** Canonical buyer-facing render, net proceeds (§6.6) and submit blockers. */
  @Get(':batchId/preview')
  @RequirePermission('batch:read')
  async preview(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.batches.preview(tenant.organisationId, batchId));
  }

  @Post(':batchId/submit')
  @HttpCode(200)
  @RequirePermission('batch:submit')
  async submit(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(submitBatchSchema)) input: SubmitBatchInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.batches.submit(tenant, batchId, input, requestIdOf(request)));
  }

  /** 🔑 APPROVED → SCHEDULED/LIVE; freezes the terms (checksum). */
  @Post(':batchId/publish')
  @RequirePermission('batch:publish')
  async publish(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(publishBatchSchema)) input: PublishBatchInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.idempotent(tenant, `batch.publish:${batchId}`, request, response, input, 200, () =>
      this.lifecycle.publish(tenant, batchId, input, requestIdOf(request)),
    );
  }

  @Post(':batchId/pause')
  @HttpCode(200)
  @RequirePermission('batch:manage')
  async pause(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(pauseBatchSchema)) input: PauseBatchInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.lifecycle.pause(tenant, batchId, input, requestIdOf(request)));
  }

  @Post(':batchId/resume')
  @HttpCode(200)
  @RequirePermission('batch:manage')
  async resume(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(resumeBatchSchema)) _input: unknown,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.lifecycle.resume(tenant, batchId, requestIdOf(request)));
  }

  /** 🔑 Goal met → closes in 24 h (buyers notified, cancellation still open). */
  @Post(':batchId/close-early')
  @RequirePermission('batch:manage')
  async closeEarly(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(closeBatchEarlySchema)) input: unknown,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.idempotent(tenant, `batch.close_early:${batchId}`, request, response, input, 200, () =>
      this.lifecycle.closeEarly(tenant, batchId, requestIdOf(request)),
    );
  }

  @Get(':batchId/amendments')
  @RequirePermission('batch:read')
  async amendments(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.lifecycle.listAmendments(tenant.organisationId, batchId));
  }

  /** 🔑 CUTOFF_EXTENSION (LIVE, once, ≤ 14 days) or DISPATCH_DELAY (FUNDED/IN_PRODUCTION). */
  @Post(':batchId/amendments')
  @RequirePermission('batch:manage')
  async amend(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(createBatchAmendmentSchema)) input: CreateBatchAmendmentInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.idempotent(tenant, `batch.amend:${batchId}`, request, response, input, 201, () =>
      this.lifecycle.createAmendment(tenant, batchId, input, requestIdOf(request)),
    );
  }

  /** 🔑⬆ OWNER only (`batch:cancel`) with a fresh CANCEL_BATCH step-up. */
  @Post(':batchId/cancel')
  @RequirePermission('batch:cancel')
  @RequireStepUp('CANCEL_BATCH')
  async cancel(
    @CurrentTenant() tenant: TenantContext,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(cancelBatchSchema)) input: CancelBatchInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.idempotent(tenant, `batch.cancel:${batchId}`, request, response, input, 200, () =>
      this.lifecycle.cancel(tenant, batchId, input, requestIdOf(request)),
    );
  }

  /** Counters and aggregates only; never buyer PII. */
  @Get(':batchId/progress')
  @RequirePermission('batch:read')
  async progress(@CurrentTenant() tenant: TenantContext, @Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.lifecycle.sellerProgress(tenant.organisationId, batchId));
  }

  private async idempotent<T>(
    tenant: TenantContext,
    operation: string,
    request: ApiRequest,
    response: Response,
    input: unknown,
    status: number,
    run: () => Promise<T>,
  ) {
    const key = requireIdempotencyKey(request);
    const result = await this.idempotency.run({ actorId: tenant.userId, operation, key, request: input }, async () => ({ status, data: await run() }));
    response.status(result.status);
    if (result.replayed) response.setHeader('Idempotent-Replayed', 'true');
    return envelope(request, result.data);
  }
}
