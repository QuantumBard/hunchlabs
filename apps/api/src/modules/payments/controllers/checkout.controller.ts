import { Body, Controller, Headers, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import {
  type CheckoutQuoteRequest,
  checkoutQuoteRequestSchema,
  type CreatePreorderCheckoutInput,
  createPreorderCheckoutSchema,
  type PaymentCallbackInput,
  paymentCallbackSchema,
} from '@hunchlabs/contracts';
import {
  type CheckoutResult,
  completeMockPayment,
  createCheckout,
  handlePaymentCallback,
  MockPaymentProvider,
  type MoneyContext,
  quoteCheckout,
  receiveWebhook,
} from '@hunchlabs/money';
import { z } from 'zod';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentActor, Public, RequireVerified } from '../../identity/decorators';
import { buyerActor, mockPaymentCompleteSchema, money, requireIdempotencyKey } from '../money.http';
import { MONEY_CONTEXT } from '../money.providers';

/** The contract names the local mock adapter `fake`. */
const publicProvider = (name: string) => (name === 'mock' ? 'fake' : name);

export function checkoutResponse(result: CheckoutResult) {
  return {
    preorder: result.preorder,
    providerCheckout: result.providerCheckout ? { ...result.providerCheckout, provider: publicProvider(result.providerCheckout.provider) } : null,
    payment: result.payment ? { ...result.payment, provider: publicProvider(result.payment.provider) } : null,
    reservationExpiresAt: result.reservationExpiresAt,
  };
}

/** Checkout (Plan 02 §11.5): signed-in buyer with a verified phone. */
@ApiTags('checkout')
@ApiBearerAuth()
@Controller('checkout')
export class CheckoutController {
  constructor(@Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext) {}

  /** Prices the cart without reserving (fills `confirmTotalMinor`). */
  @Post('quote')
  @HttpCode(200)
  @RequireVerified('phone')
  async quote(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(checkoutQuoteRequestSchema)) body: CheckoutQuoteRequest,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await money(() => quoteCheckout(this.ctx, actor.userId, body)));
  }

  /** 🔑 Reserves units for the reservation TTL and opens the provider order. A retry with the same key replays. */
  @Post('preorders')
  @HttpCode(201)
  @RequireVerified('phone')
  async create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(createPreorderCheckoutSchema)) body: CreatePreorderCheckoutInput,
    @Req() request: ApiRequest,
  ) {
    const key = requireIdempotencyKey(request);
    const result = await money(() =>
      createCheckout(
        this.ctx,
        buyerActor(actor, request),
        {
          batchId: body.batchId,
          termsVersionId: body.termsVersionId,
          items: body.items,
          addressId: body.addressId,
          confirmTotalMinor: BigInt(body.confirmTotalMinor),
          ...(body.attribution ? { attribution: body.attribution } : {}),
          ...(body.publicDisplayConsent !== undefined ? { publicDisplayConsent: body.publicDisplayConsent } : {}),
        },
        key,
      ),
    );
    return envelope(request, checkoutResponse(result));
  }

  /** Browser handoff after the provider widget: advisory, the webhook stays the source of truth. */
  @Post('preorders/:preorderId/payment-callback')
  @HttpCode(200)
  async paymentCallback(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('preorderId', ParseUUIDPipe) preorderId: string,
    @Body(new ZodValidationPipe(paymentCallbackSchema.or(paymentCallbackSchema.extend({ provider: z.literal('mock') })))) body: PaymentCallbackInput,
    @Req() request: ApiRequest,
  ) {
    const result = await money(() =>
      handlePaymentCallback(this.ctx, actor.userId, preorderId, {
        providerOrderId: body.providerOrderId,
        providerPaymentId: body.providerPaymentId,
        signature: body.signature,
      }),
    );
    return envelope(request, result);
  }
}

/**
 * Local mock adapter only (`PAYMENT_PROVIDER=mock`, never hosted): "pays" the order, delivers
 * the signed webhooks into the inbox (the worker processes them) and returns the signed triple
 * for the payment callback. 404 everywhere else.
 */
@ApiTags('dev')
@ApiBearerAuth()
@Controller('dev/mock-payments')
export class DevMockPaymentsController {
  constructor(@Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext) {}

  @Post(':providerOrderId/complete')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async complete(
    @Param('providerOrderId') providerOrderId: string,
    @Body(new ZodValidationPipe(mockPaymentCompleteSchema)) body: { outcome: 'success' | 'failure' },
    @Req() request: ApiRequest,
  ) {
    if (!(this.ctx.provider instanceof MockPaymentProvider) || this.ctx.config.provider.hosted) throw new NotFoundException();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(providerOrderId)) throw new NotFoundException();
    const result = await money(() => completeMockPayment(this.ctx, providerOrderId, body.outcome, { processInline: false }));
    return envelope(request, result);
  }
}

/**
 * `POST /webhooks/payments/:provider`: raw-body HMAC verification, then the inbox (dedupe on the
 * provider event id). Processing is asynchronous in the worker, so this answers fast; a
 * duplicate delivery is acknowledged with 200 so the provider stops retrying.
 */
@ApiTags('webhooks')
@Controller('webhooks/payments')
export class PaymentWebhooksController {
  constructor(@Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext) {}

  @Post(':provider')
  @Public()
  @HttpCode(200)
  async receive(
    @Param('provider') provider: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() request: ApiRequest & { rawBody?: Buffer },
  ) {
    const result = await money(() => receiveWebhook(this.ctx, { provider, rawBody: request.rawBody, headers }));
    return envelope(request, { received: true, duplicate: result.status === 'DUPLICATE' });
  }
}
