import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  acceptChargebackSchema,
  acknowledgeGrievanceSchema,
  type AdminPayoutDetailDto,
  type AdminQueueQuery,
  adminQueueQuerySchema,
  type AdminRefundDetailDto,
  type ApprovePayoutInput,
  approvePayoutSchema,
  chargebackEvidenceSchema,
  manualApproveRefundSchema,
  type ManualCompleteRefundInput,
  manualCompleteRefundSchema,
  type ReconciliationQuery,
  reconciliationQuerySchema,
  rejectPayoutSchema,
  type ResolveGrievanceInput,
  resolveGrievanceSchema,
  resolveReconciliationDiscrepancySchema,
  type ResolveRiskSignalInput,
  resolveRiskSignalSchema,
  type RetryRefundInput,
  retryRefundSchema,
  verifyPayoutPoSchema,
  type VoidPreorderInput,
  voidPreorderSchema,
} from '@hunchlabs/contracts';
import {
  acceptChargeback,
  approveManualRefund,
  approvePayout,
  batchLedger,
  dailyReconciliationReport,
  getChargeback,
  getGrievance,
  getPayout,
  getRefund,
  listDiscrepancies,
  listRiskSignals,
  type MoneyAdminQueue,
  moneyAdminQueue,
  type MoneyContext,
  recordManualRefund,
  rejectPayout,
  resolveDiscrepancy,
  resolveGrievance,
  resolveRiskSignal,
  respondToGrievance,
  retryRefund,
  submitChargebackEvidence,
  verifyAdvancePo,
  voidPreorder,
} from '@hunchlabs/money';
import type { z } from 'zod';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { AdminRoutes } from '../../admin-identity/admin-routes.decorator';
import { CurrentActor, RequirePlatformPermissions, RequireStepUp } from '../../identity/decorators';
import {
  discrepancyQuerySchema,
  idempotent,
  money,
  paged,
  requireIdempotencyKey,
  riskSignalQuerySchema,
  staffActor,
} from '../money.http';
import { MONEY_CONTEXT } from '../money.providers';

/**
 * Staff money operations (Plan 02 §11.6): work queues, payout approvals (maker-checker), refund
 * manual queue, risk decisions, reconciliation, ledger, grievances, chargebacks. Batch
 * interventions (`/admin/batches/:id/{risk-hold,force-cancel,force-fail}`) live in the
 * moderation console and reach money through `batch.cancelled` / `batch.failed`.
 */
@AdminRoutes('admin-money')
@Controller('admin')
export class AdminMoneyController {
  constructor(@Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext) {}

  // ------------------------------------------------------------------ queues

  @Get('queues/risk')
  @RequirePlatformPermissions('admin.risk:decide')
  riskQueue(@Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue('risk', query, request);
  }

  @Get('queues/grievances')
  @RequirePlatformPermissions('admin.grievance:manage')
  grievanceQueue(@Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue('grievances', query, request);
  }

  @Get('queues/refund-failures')
  @RequirePlatformPermissions('admin.refund:execute')
  refundQueue(@Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue('refund-failures', query, request);
  }

  @Get('queues/payout-approvals')
  @RequirePlatformPermissions('admin.payout:approve')
  payoutQueue(@Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue('payout-approvals', query, request);
  }

  @Get('queues/chargebacks')
  @RequirePlatformPermissions('admin.finance:read')
  chargebackQueue(@Query(new ZodValidationPipe(adminQueueQuerySchema)) query: AdminQueueQuery, @Req() request: ApiRequest) {
    return this.queue('chargebacks', query, request);
  }

  private async queue(queue: MoneyAdminQueue, query: AdminQueueQuery, request: ApiRequest) {
    const result = await money(() =>
      moneyAdminQueue(this.ctx, queue, { limit: query.limit, ...(query.cursor ? { cursor: query.cursor } : {}), ...(query.overdueOnly !== undefined ? { overdueOnly: query.overdueOnly } : {}) }),
    );
    return paged(request, result, query.limit);
  }

  // ------------------------------------------------------------------ payouts

  /** Includes `requestedById` / `approvedById` and the PO verifier, for maker-checker in the console. */
  @Get('payouts/:payoutId')
  @RequirePlatformPermissions('admin.finance:read')
  async payout(@Param('payoutId', ParseUUIDPipe) payoutId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.payoutView(payoutId));
  }

  /** ⬆🔑 Tranche A: Finance verifies the supplier PO (verifier ≠ requester). */
  @Post('payouts/:payoutId/verify-po')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.payout:approve')
  @RequireStepUp('APPROVE_PAYOUT')
  async verifyPo(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @Body(new ZodValidationPipe(verifyPayoutPoSchema)) body: z.infer<typeof verifyPayoutPoSchema>,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: actor.userId, operation: 'payout.verify_po', key, request: { payoutId, body } }, async () => {
      await verifyAdvancePo(this.ctx, staffActor(actor, request), payoutId, body.note);
      return this.payoutView(payoutId);
    });
    return envelope(request, data);
  }

  /** ⬆🔑 Maker-checker: approver ≠ requester ≠ PO verifier; `confirmNetMinor` must equal the computed net. */
  @Post('payouts/:payoutId/approve')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.payout:approve')
  @RequireStepUp('APPROVE_PAYOUT')
  async approve(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @Body(new ZodValidationPipe(approvePayoutSchema)) body: ApprovePayoutInput,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: actor.userId, operation: 'payout.approve', key, request: { payoutId, body } }, async () => {
      await approvePayout(this.ctx, staffActor(actor, request), payoutId, { confirmNetMinor: BigInt(body.confirmNetMinor), ...(body.note ? { note: body.note } : {}) });
      return this.payoutView(payoutId);
    });
    return envelope(request, data);
  }

  @Post('payouts/:payoutId/reject')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.payout:approve')
  @RequireStepUp('APPROVE_PAYOUT')
  async reject(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @Body(new ZodValidationPipe(rejectPayoutSchema)) body: z.infer<typeof rejectPayoutSchema>,
    @Req() request: ApiRequest,
  ) {
    await money(() => rejectPayout(this.ctx, staffActor(actor, request), payoutId, body.reason));
    return envelope(request, await this.payoutView(payoutId));
  }

  private async payoutView(payoutId: string): Promise<AdminPayoutDetailDto> {
    const dto = await money(() => getPayout(this.ctx, payoutId));
    const row = await this.ctx.db.payout.findUnique({ where: { id: payoutId }, select: { poVerifiedById: true, poVerifiedAt: true, supplierName: true, supplierGstin: true, supplierPoAmountMinor: true, evidenceAssetIds: true } });
    return {
      ...dto,
      poVerifiedById: row?.poVerifiedById ?? null,
      poVerifiedAt: row?.poVerifiedAt ? row.poVerifiedAt.toISOString() : null,
      supplierName: row?.supplierName ?? null,
      supplierGstin: row?.supplierGstin ?? null,
      supplierPoAmountMinor: row?.supplierPoAmountMinor !== null && row?.supplierPoAmountMinor !== undefined ? Number(row.supplierPoAmountMinor) : null,
      poAssetIds: row?.evidenceAssetIds ?? [],
    };
  }

  // ------------------------------------------------------------------ refunds

  /** The refund plus the recorded manual payment: the console needs the recorder to enforce maker-checker. */
  private async refundView(refundId: string): Promise<AdminRefundDetailDto> {
    const dto = await money(() => getRefund(this.ctx, refundId));
    const row = await this.ctx.db.refund.findUnique({ where: { id: refundId }, select: { manualPayoutRef: true } });
    if (!row?.manualPayoutRef) return { ...dto, manualPayment: null };
    const recorded = await this.ctx.db.auditLog.findFirst({
      where: { resourceType: 'Refund', resourceId: refundId, action: 'refund.manual_recorded' },
      orderBy: { createdAt: 'desc' },
      select: { actorId: true, createdAt: true },
    });
    return {
      ...dto,
      manualPayment: { bankReference: row.manualPayoutRef, recordedById: recorded?.actorId ?? null, recordedAt: recorded ? recorded.createdAt.toISOString() : null },
    };
  }


  @Get('refunds/:refundId')
  @RequirePlatformPermissions('admin.finance:read')
  async refund(@Param('refundId', ParseUUIDPipe) refundId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.refundView(refundId));
  }

  /** ⬆🔑 Re-queue a FAILED / MANUAL_REQUIRED refund for the provider (the worker executes it). */
  @Post('refunds/:refundId/retry')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.refund:execute')
  @RequireStepUp('EXECUTE_MANUAL_REFUND')
  async retry(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Body(new ZodValidationPipe(retryRefundSchema)) body: RetryRefundInput,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: actor.userId, operation: 'refund.retry', key, request: { refundId, body } }, async () => {
      await retryRefund(this.ctx, staffActor(actor, request), refundId, body.note);
      return getRefund(this.ctx, refundId);
    });
    return envelope(request, data);
  }

  /** ⬆🔑 Maker step: records the out-of-band UPI/NEFT payment. A second staff member approves it. */
  @Post('refunds/:refundId/manual-complete')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.refund:execute')
  @RequireStepUp('EXECUTE_MANUAL_REFUND')
  async manualComplete(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Body(new ZodValidationPipe(manualCompleteRefundSchema)) body: ManualCompleteRefundInput,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: actor.userId, operation: 'refund.manual_complete', key, request: { refundId, body } }, async () => {
      await recordManualRefund(this.ctx, staffActor(actor, request), refundId, {
        destination: body.destination,
        amountMinor: BigInt(body.amountMinor),
        bankReference: body.bankReference,
        paidAt: new Date(body.paidAt),
        reason: body.reason,
        ...(body.proofAssetId ? { proofAssetId: body.proofAssetId } : {}),
      });
      return getRefund(this.ctx, refundId);
    });
    return envelope(request, data);
  }

  /** ⬆🔑 Checker step (approver ≠ recorder): books the manual refund. */
  @Post('refunds/:refundId/manual-approve')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.refund:execute')
  @RequireStepUp('EXECUTE_MANUAL_REFUND')
  async manualApprove(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Body(new ZodValidationPipe(manualApproveRefundSchema)) body: z.infer<typeof manualApproveRefundSchema>,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: actor.userId, operation: 'refund.manual_approve', key, request: { refundId, body } }, async () => {
      await approveManualRefund(this.ctx, staffActor(actor, request), refundId);
      return getRefund(this.ctx, refundId);
    });
    return envelope(request, data);
  }

  // ------------------------------------------------------------------ risk

  @Get('risk-signals')
  @RequirePlatformPermissions('admin.risk:decide')
  async riskSignals(@Query(new ZodValidationPipe(riskSignalQuerySchema)) query: z.infer<typeof riskSignalQuerySchema>, @Req() request: ApiRequest) {
    const result = await money(() =>
      listRiskSignals(this.ctx, { limit: query.limit, ...(query.cursor ? { cursor: query.cursor } : {}), ...(query.open !== undefined ? { open: query.open } : {}), ...(query.batchId ? { batchId: query.batchId } : {}) }),
    );
    return paged(request, result, query.limit);
  }

  @Post('risk-signals/:signalId/resolve')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.risk:decide')
  async resolveSignal(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('signalId', ParseUUIDPipe) signalId: string,
    @Body(new ZodValidationPipe(resolveRiskSignalSchema)) body: ResolveRiskSignalInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await money(() => resolveRiskSignal(this.ctx, staffActor(actor, request), signalId, { resolution: body.resolution, ...(body.note ? { note: body.note } : {}) })));
  }

  /** 🔑 Fraud void: full refund, excluded from capital. */
  @Post('preorders/:preorderId/void')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.risk:decide')
  async voidPreorder(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('preorderId', ParseUUIDPipe) preorderId: string,
    @Body(new ZodValidationPipe(voidPreorderSchema)) body: VoidPreorderInput,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: actor.userId, operation: 'preorder.void', key, request: { preorderId, body } }, () =>
      voidPreorder(this.ctx, staffActor(actor, request), preorderId, { reason: body.reason, riskSignalIds: body.riskSignalIds }),
    );
    return envelope(request, data);
  }

  // ------------------------------------------------------------------ finance

  @Get('reconciliation/daily')
  @RequirePlatformPermissions('admin.finance:read')
  async daily(@Query(new ZodValidationPipe(reconciliationQuerySchema)) query: ReconciliationQuery, @Req() request: ApiRequest) {
    return envelope(request, await money(() => dailyReconciliationReport(this.ctx, query.date)));
  }

  @Get('reconciliation/discrepancies')
  @RequirePlatformPermissions('admin.finance:read')
  async discrepancies(@Query(new ZodValidationPipe(discrepancyQuerySchema)) query: z.infer<typeof discrepancyQuerySchema>, @Req() request: ApiRequest) {
    const result = await money(() => listDiscrepancies(this.ctx, { limit: query.limit, ...(query.cursor ? { cursor: query.cursor } : {}), ...(query.status ? { status: query.status } : {}) }));
    return paged(request, result, query.limit);
  }

  /** Never automatic: a human resolves (or ignores) each discrepancy with a note. */
  @Post('reconciliation/discrepancies/:discrepancyId/resolve')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.finance:read', 'admin.payout:approve')
  async resolveDiscrepancy(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('discrepancyId', ParseUUIDPipe) discrepancyId: string,
    @Body(new ZodValidationPipe(resolveReconciliationDiscrepancySchema)) body: z.infer<typeof resolveReconciliationDiscrepancySchema>,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await money(() => resolveDiscrepancy(this.ctx, staffActor(actor, request), discrepancyId, { status: body.status, note: body.note })));
  }

  @Get('ledger/batches/:batchId')
  @RequirePlatformPermissions('admin.finance:read')
  async ledger(@Param('batchId', ParseUUIDPipe) batchId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => batchLedger(this.ctx, batchId)));
  }

  // ------------------------------------------------------------------ grievances

  @Get('grievances/:grievanceId')
  @RequirePlatformPermissions('admin.grievance:manage')
  async grievance(@Param('grievanceId', ParseUUIDPipe) grievanceId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => getGrievance(this.ctx, grievanceId)));
  }

  /** Acknowledges within the 48 h SLA with a first staff reply. */
  @Post('grievances/:grievanceId/acknowledge')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.grievance:manage')
  async acknowledge(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('grievanceId', ParseUUIDPipe) grievanceId: string,
    @Body(new ZodValidationPipe(acknowledgeGrievanceSchema)) body: z.infer<typeof acknowledgeGrievanceSchema>,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await money(() => respondToGrievance(this.ctx, staffActor(actor, request), grievanceId, 'STAFF', { body: body.body, evidenceAssetIds: [] })));
  }

  @Post('grievances/:grievanceId/resolve')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.grievance:manage')
  async resolveGrievance(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('grievanceId', ParseUUIDPipe) grievanceId: string,
    @Body(new ZodValidationPipe(resolveGrievanceSchema)) body: ResolveGrievanceInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await money(() =>
        resolveGrievance(this.ctx, staffActor(actor, request), grievanceId, {
          resolution: body.resolution,
          remedy: body.remedy,
          ...(body.refundAmountMinor !== undefined ? { refundAmountMinor: BigInt(body.refundAmountMinor) } : {}),
        }),
      ),
    );
  }

  // ------------------------------------------------------------------ chargebacks

  @Get('chargebacks/:chargebackId')
  @RequirePlatformPermissions('admin.finance:read')
  async chargeback(@Param('chargebackId', ParseUUIDPipe) chargebackId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => getChargeback(this.ctx, chargebackId)));
  }

  @Post('chargebacks/:chargebackId/evidence')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.refund:execute')
  async evidence(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('chargebackId', ParseUUIDPipe) chargebackId: string,
    @Body(new ZodValidationPipe(chargebackEvidenceSchema)) body: z.infer<typeof chargebackEvidenceSchema>,
    @Req() request: ApiRequest,
  ) {
    await money(() => submitChargebackEvidence(this.ctx, staffActor(actor, request), chargebackId, body.evidenceAssetIds));
    return envelope(request, await money(() => getChargeback(this.ctx, chargebackId)));
  }

  @Post('chargebacks/:chargebackId/accept')
  @HttpCode(200)
  @RequirePlatformPermissions('admin.refund:execute')
  async accept(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('chargebackId', ParseUUIDPipe) chargebackId: string,
    @Body(new ZodValidationPipe(acceptChargebackSchema)) body: z.infer<typeof acceptChargebackSchema>,
    @Req() request: ApiRequest,
  ) {
    await money(() => acceptChargeback(this.ctx, staffActor(actor, request), chargebackId, body.note));
    return envelope(request, await money(() => getChargeback(this.ctx, chargebackId)));
  }
}
