import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type AdminBatchInterventionInput,
  adminBatchInterventionSchema,
  type AdminQueueQuery,
  adminQueueQuerySchema,
  type AssignModerationCaseInput,
  assignModerationCaseSchema,
  type ModerationDecisionInput,
  moderationDecisionSchema,
  type ReinstateOrganisationInput,
  reinstateOrganisationSchema,
  type SetRiskHoldInput,
  setRiskHoldSchema,
  type SetSellerTierInput,
  setSellerTierSchema,
  type SuspendOrganisationInput,
  suspendOrganisationSchema,
} from '@hunchlabs/contracts';
import type { Response } from 'express';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { AdminRoutes } from '../../admin-identity/admin-routes.decorator';
import { BatchLifecycleService } from '../../batches/services/batch-lifecycle.service';
import { BatchesService } from '../../batches/services/batches.service';
import { CurrentActor, RequirePlatformPermissions, RequireStepUp } from '../../identity/decorators';
import { SellerAdminService } from '../../sellers/services/seller-admin.service';
import { paginated, requestIdOf, requireIdempotencyKey } from '../../sellers/shared/http';
import { IdempotencyService } from '../../sellers/shared/idempotency.service';
import { AdminModerationService, type ModerationQueue } from '../admin-moderation.service';

/**
 * `/v1/admin/queues/{seller-kyb,products,batch-terms,media}` and `/v1/admin/moderation/cases/*`
 * (`admin.moderation:decide`). Static queue paths so other modules can add their own queues.
 */
@AdminRoutes('admin-moderation')
@Controller('admin')
export class AdminModerationController {
  constructor(private readonly moderation: AdminModerationService) {}

  @Get('queues/seller-kyb')
  @RequirePlatformPermissions('admin.moderation:decide')
  async sellerKyb(@CurrentActor() actor: AuthenticatedActor, @Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue(actor, 'seller-kyb', query, request);
  }

  @Get('queues/products')
  @RequirePlatformPermissions('admin.moderation:decide')
  async products(@CurrentActor() actor: AuthenticatedActor, @Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue(actor, 'products', query, request);
  }

  @Get('queues/batch-terms')
  @RequirePlatformPermissions('admin.moderation:decide')
  async batchTerms(@CurrentActor() actor: AuthenticatedActor, @Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue(actor, 'batch-terms', query, request);
  }

  @Get('queues/media')
  @RequirePlatformPermissions('admin.moderation:decide')
  async mediaQueue(@CurrentActor() actor: AuthenticatedActor, @Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue(actor, 'media', query, request);
  }

  @Get('moderation/cases/:caseId')
  @RequirePlatformPermissions('admin.moderation:decide')
  async detail(@Param('caseId', ParseUUIDPipe) caseId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.moderation.detail(caseId));
  }

  @Post('moderation/cases/:caseId/assign')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.moderation:decide')
  async assign(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('caseId', ParseUUIDPipe) caseId: string,
    @Body(new ZodValidationPipe(assignModerationCaseSchema)) input: AssignModerationCaseInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.moderation.assign(actor, caseId, input, requestIdOf(request)));
  }

  @Post('moderation/cases/:caseId/decision')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.moderation:decide')
  async decide(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('caseId', ParseUUIDPipe) caseId: string,
    @Body(new ZodValidationPipe(moderationDecisionSchema)) input: ModerationDecisionInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.moderation.decide(actor, caseId, input, requestIdOf(request)));
  }

  /** ≤ 5-minute signed URL for a stored file (KYB documents, labels, evidence); audited. */
  @Get('assets/:assetId/url')
  @RequirePlatformPermissions('admin.moderation:decide')
  async assetUrl(@CurrentActor() actor: AuthenticatedActor, @Param('assetId', ParseUUIDPipe) assetId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.moderation.assetUrl(actor, assetId, requestIdOf(request)));
  }

  /** ≤ 5-minute signed URL for a file attached to a payout (supplier PO, spend proof), for Finance; audited. */
  @Get('payouts/:payoutId/files/:assetId/url')
  @RequirePlatformPermissions('admin.finance:read')
  async payoutFileUrl(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.moderation.payoutFileUrl(actor, payoutId, assetId, requestIdOf(request)));
  }

  private async queue(actor: AuthenticatedActor, queue: ModerationQueue, query: AdminQueueQuery, request: ApiRequest) {
    const { data, page } = await this.moderation.queue(actor, queue, query);
    return paginated(request, data, page);
  }
}

/** `/v1/admin/organisations/:orgId/{suspend,reinstate,tier}` ⬆ (`admin.seller:manage`). */
@AdminRoutes('admin-sellers')
@Controller('admin/organisations/:orgId')
export class AdminSellersController {
  constructor(private readonly sellers: SellerAdminService) {}

  @Post('suspend')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.seller:manage')
  @RequireStepUp('MANAGE_SELLER')
  async suspend(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body(new ZodValidationPipe(suspendOrganisationSchema)) input: SuspendOrganisationInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.sellers.suspend(actor, orgId, input, requestIdOf(request)));
  }

  @Post('reinstate')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.seller:manage')
  @RequireStepUp('MANAGE_SELLER')
  async reinstate(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body(new ZodValidationPipe(reinstateOrganisationSchema)) input: ReinstateOrganisationInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.sellers.reinstate(actor, orgId, input, requestIdOf(request)));
  }

  @Post('tier')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.seller:manage')
  @RequireStepUp('MANAGE_SELLER')
  async tier(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body(new ZodValidationPipe(setSellerTierSchema)) input: SetSellerTierInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.sellers.setTier(actor, orgId, input, requestIdOf(request)));
  }
}

/** `/v1/admin/batches/:batchId/{risk-hold,force-cancel,force-fail}` ⬆ 🔑 (`admin.batch:intervene`). */
@AdminRoutes('admin-batches')
@Controller('admin/batches/:batchId')
export class AdminBatchesController {
  constructor(
    private readonly lifecycle: BatchLifecycleService,
    private readonly batches: BatchesService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @RequirePlatformPermissions('admin.batch:intervene')
  async get(@Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.batches.detail(null, batchId));
  }

  @Post('risk-hold')
  @RequirePlatformPermissions('admin.batch:intervene')
  @RequireStepUp('INTERVENE_BATCH')
  async riskHold(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(setRiskHoldSchema)) input: SetRiskHoldInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.idempotent(actor, `admin.batch.risk_hold:${batchId}`, request, response, input, async () => {
      await this.lifecycle.setRiskHold(batchId, input.hold, { actorId: actor.userId, requestId: requestIdOf(request), reason: input.reason });
      return this.batches.detail(null, batchId);
    });
  }

  @Post('force-cancel')
  @RequirePlatformPermissions('admin.batch:intervene')
  @RequireStepUp('INTERVENE_BATCH')
  async forceCancel(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(adminBatchInterventionSchema)) input: AdminBatchInterventionInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.idempotent(actor, `admin.batch.force_cancel:${batchId}`, request, response, input, async () => {
      await this.lifecycle.cancelBatch(batchId, { actorId: actor.userId, actorType: 'STAFF', requestId: requestIdOf(request), reason: input.reason });
      return this.batches.detail(null, batchId);
    });
  }

  @Post('force-fail')
  @RequirePlatformPermissions('admin.batch:intervene')
  @RequireStepUp('INTERVENE_BATCH')
  async forceFail(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body(new ZodValidationPipe(adminBatchInterventionSchema)) input: AdminBatchInterventionInput,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.idempotent(actor, `admin.batch.force_fail:${batchId}`, request, response, input, async () => {
      await this.lifecycle.forceFail(batchId, { actorId: actor.userId, requestId: requestIdOf(request), reason: input.reason });
      return this.batches.detail(null, batchId);
    });
  }

  private async idempotent<T>(actor: AuthenticatedActor, operation: string, request: ApiRequest, response: Response, input: unknown, run: () => Promise<T>) {
    const key = requireIdempotencyKey(request);
    const result = await this.idempotency.run({ actorId: actor.userId, operation, key, request: input }, async () => ({ status: 200, data: await run() }));
    response.status(result.status);
    if (result.replayed) response.setHeader('Idempotent-Replayed', 'true');
    return envelope(request, result.data);
  }
}
