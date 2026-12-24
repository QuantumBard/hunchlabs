import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type AmendmentResponseInput,
  amendmentResponseSchema,
  type BuyerPreorderListQuery,
  buyerPreorderListQuerySchema,
  type CancelPreorderInput,
  cancelPreorderSchema,
  type ConfirmDeliveryInput,
  confirmDeliverySchema,
  type CreateAddressInput,
  createAddressSchema,
  type CreateGrievanceInput,
  createGrievanceSchema,
  type GrievanceListQuery,
  grievanceListQuerySchema,
  grievanceResponseSchema,
  type UpdateAddressInput,
  updateAddressSchema,
} from '@hunchlabs/contracts';
import {
  buyerPreorderDto,
  cancelPreorderByBuyer,
  confirmDeliveryByBuyer,
  createAddress,
  createGrievance,
  deleteAddress,
  getGrievance,
  listAddresses,
  listBuyerPreorders,
  listGrievances,
  type MoneyContext,
  respondToAmendment,
  respondToGrievance,
  updateAddress,
} from '@hunchlabs/money';
import type { z } from 'zod';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor } from '../../identity/decorators';
import { buyerActor, idempotent, money, paged, requireIdempotencyKey } from '../money.http';
import { MONEY_CONTEXT } from '../money.providers';

/** Buyer area (Plan 02 §11.5): own pre-orders, address book, grievances. */
@ApiTags('buyer')
@ApiBearerAuth()
@Controller('me')
export class BuyerController {
  constructor(@Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext) {}

  // ------------------------------------------------------------------ pre-orders

  @Get('preorders')
  async preorders(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(buyerPreorderListQuerySchema)) query: BuyerPreorderListQuery,
    @Req() request: ApiRequest,
  ) {
    const result = await money(() =>
      listBuyerPreorders(this.ctx, actor.userId, { limit: query.limit, ...(query.cursor ? { cursor: query.cursor } : {}), ...(query.status ? { status: query.status } : {}) }),
    );
    return paged(request, result, query.limit);
  }

  /** Timeline, refunds with ARN, tracking. The UI polls this until CONFIRMED / PAYMENT_FAILED. */
  @Get('preorders/:preorderId')
  async preorder(@CurrentActor() actor: AuthenticatedActor, @Param('preorderId', ParseUUIDPipe) preorderId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => buyerPreorderDto(this.ctx, preorderId, actor.userId)));
  }

  /** Tax invoices / vouchers issued for the pre-order (PDF rendering is deferred: `downloadUrl` is null until then). */
  @Get('preorders/:preorderId/documents')
  async documents(@CurrentActor() actor: AuthenticatedActor, @Param('preorderId', ParseUUIDPipe) preorderId: string, @Req() request: ApiRequest) {
    const preorder = await this.ctx.db.preorder.findFirst({ where: { id: preorderId, buyerUserId: actor.userId }, select: { id: true } });
    if (!preorder) throw new NotFoundException();
    const rows = await this.ctx.db.sellerInvoice.findMany({ where: { preorderId }, orderBy: { issuedAt: 'asc' } });
    return envelope(request, {
      preorderId,
      documents: rows.map((row) => ({ id: row.id, kind: row.kind, number: `${row.series}/${row.number}`, issuedAt: row.issuedAt.toISOString(), downloadUrl: null })),
    });
  }

  /** 🔑 Free cancellation before the batch closes (full refund when paid). */
  @Post('preorders/:preorderId/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('preorderId', ParseUUIDPipe) preorderId: string,
    @Body(new ZodValidationPipe(cancelPreorderSchema)) body: CancelPreorderInput,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const data = await idempotent(this.ctx, { actorId: actor.userId, operation: 'preorder.cancel', key, request: { preorderId, body } }, () =>
      cancelPreorderByBuyer(this.ctx, buyerActor(actor, request), preorderId, { reason: body.reason, ...(body.note ? { note: body.note } : {}) }),
    );
    return envelope(request, data);
  }

  /** CONTINUE or REFUND for a dispatch delay. */
  @Post('preorders/:preorderId/amendment-response')
  @HttpCode(200)
  async amendmentResponse(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('preorderId', ParseUUIDPipe) preorderId: string,
    @Body(new ZodValidationPipe(amendmentResponseSchema)) body: AmendmentResponseInput,
    @Req() request: ApiRequest,
  ) {
    await money(() => respondToAmendment(this.ctx, buyerActor(actor, request), preorderId, { amendmentId: body.amendmentId, outcome: body.outcome }));
    return envelope(request, await money(() => buyerPreorderDto(this.ctx, preorderId, actor.userId)));
  }

  @Post('preorders/:preorderId/confirm-delivery')
  @HttpCode(200)
  async confirmDelivery(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('preorderId', ParseUUIDPipe) preorderId: string,
    @Body(new ZodValidationPipe(confirmDeliverySchema)) body: ConfirmDeliveryInput,
    @Req() request: ApiRequest,
  ) {
    await money(() => confirmDeliveryByBuyer(this.ctx, buyerActor(actor, request), preorderId, { receivedInGoodCondition: body.receivedInGoodCondition }));
    return envelope(request, await money(() => buyerPreorderDto(this.ctx, preorderId, actor.userId)));
  }

  // ------------------------------------------------------------------ addresses

  @Get('addresses')
  async addresses(@CurrentActor() actor: AuthenticatedActor, @Req() request: ApiRequest) {
    return envelope(request, await money(() => listAddresses(this.ctx, actor.userId)));
  }

  @Post('addresses')
  @HttpCode(201)
  async createAddress(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(createAddressSchema)) body: CreateAddressInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await money(() => createAddress(this.ctx, actor.userId, body)));
  }

  @Patch('addresses/:addressId')
  async updateAddress(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('addressId', ParseUUIDPipe) addressId: string,
    @Body(new ZodValidationPipe(updateAddressSchema)) body: UpdateAddressInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await money(() => updateAddress(this.ctx, actor.userId, addressId, body)));
  }

  @Delete('addresses/:addressId')
  @HttpCode(204)
  async deleteAddress(@CurrentActor() actor: AuthenticatedActor, @Param('addressId', ParseUUIDPipe) addressId: string): Promise<void> {
    await money(() => deleteAddress(this.ctx, actor.userId, addressId));
  }

  // ------------------------------------------------------------------ grievances

  /** Returns the ticket number at once (Consumer Protection (E-Commerce) Rules). */
  @Post('grievances')
  @HttpCode(201)
  async createGrievance(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(createGrievanceSchema)) body: CreateGrievanceInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await money(() =>
        createGrievance(this.ctx, buyerActor(actor, request), {
          category: body.category,
          subject: body.subject,
          description: body.description,
          evidenceAssetIds: body.evidenceAssetIds,
          ...(body.preorderId ? { preorderId: body.preorderId } : {}),
          ...(body.batchId ? { batchId: body.batchId } : {}),
        }),
      ),
    );
  }

  @Get('grievances')
  async grievances(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(grievanceListQuerySchema)) query: GrievanceListQuery,
    @Req() request: ApiRequest,
  ) {
    const result = await money(() =>
      listGrievances(this.ctx, { buyerUserId: actor.userId }, {
        limit: query.limit,
        ...(query.cursor ? { cursor: query.cursor } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
      }),
    );
    return paged(request, result, query.limit);
  }

  @Get('grievances/:grievanceId')
  async grievance(@CurrentActor() actor: AuthenticatedActor, @Param('grievanceId', ParseUUIDPipe) grievanceId: string, @Req() request: ApiRequest) {
    return envelope(request, await money(() => getGrievance(this.ctx, grievanceId, { buyerUserId: actor.userId })));
  }

  /** The buyer replies (also re-opens an AWAITING_BUYER ticket). */
  @Post('grievances/:grievanceId/responses')
  @HttpCode(201)
  async reply(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('grievanceId', ParseUUIDPipe) grievanceId: string,
    @Body(new ZodValidationPipe(grievanceResponseSchema)) body: z.infer<typeof grievanceResponseSchema>,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await money(() =>
        respondToGrievance(this.ctx, buyerActor(actor, request), grievanceId, 'BUYER', { body: body.body, evidenceAssetIds: body.evidenceAssetIds }, { buyerUserId: actor.userId }),
      ),
    );
  }
}
