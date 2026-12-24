import { randomUUID } from 'node:crypto';

import type { AttributionTouch, BuyerPreorderDto, ProviderCheckoutDto } from '@hunchlabs/contracts';
import type { $Enums, Prisma } from '@hunchlabs/database';
import {
  allocateMinor,
  assertConfirmTotal,
  CAPACITY_HOLDING_PREORDER_STATUSES,
  CartValidationError,
  preorderBuyerCancelBlockers,
  priceCart,
  splitInclusiveTax,
  TotalMismatchError,
} from '@hunchlabs/domain';

import { audit, type MoneyActor } from '../audit.js';
import type { MoneyContext } from '../context.js';
import { sha256Hex } from '../crypto.js';
import { advisoryLock, inTx, lockRow, type MoneyTx } from '../db.js';
import { conflict, forbiddenMoney, MoneyError, notFound, semantic, upstream } from '../errors.js';
import { appendOutbox } from '../outbox.js';
import { applyCapture } from '../payments/capture.js';
import { receiveWebhook } from '../payments/inbox.js';
import { processPaymentEvent } from '../payments/processor.js';
import { MockPaymentProvider } from '../provider/mock.js';
import { ProviderError, type TransferPlanLine } from '../provider/port.js';
import { refundPreorderInTx } from '../refunds/service.js';
import { AWAITING_PAYMENT_STATUSES, closeAtOf, loadBatch, lockBatch, releaseReservedUnits, transitionPayment, transitionPreorder, type BatchTerms, type BatchWithTerms } from '../shared.js';
import { addMinutes, istYearSuffix, randomDocumentDigits } from '../util.js';
import { buyerPreorderDto } from './views.js';
import { resolveZone } from './zones.js';

export interface CheckoutLineInput {
  tierId: string;
  quantity: number;
}

export interface CheckoutInput {
  batchId: string;
  termsVersionId: string;
  items: CheckoutLineInput[];
  addressId: string;
  confirmTotalMinor: bigint;
  attribution?: AttributionTouch;
  publicDisplayConsent?: boolean;
}

export interface CheckoutPaymentAlias {
  provider: string;
  providerOrderId: string;
  amountMinor: number;
  currency: string;
  keyId: string | null;
}

export interface CheckoutResult {
  preorder: BuyerPreorderDto;
  providerCheckout: (Omit<ProviderCheckoutDto, 'provider'> & { provider: string }) | null;
  reservationExpiresAt: string | null;
  /** Browser payment-flow contract (alias of providerCheckout's core fields). */
  payment: CheckoutPaymentAlias | null;
}

type CheckoutBatch = BatchWithTerms & { currentTerms: BatchTerms };

interface PricingContext {
  batch: CheckoutBatch;
  tiers: Prisma.BatchTierGetPayload<{ include: { variant: { select: { productId: true; shippingWeightGrams: true } } } }>[];
  product: { title: string; hsnCode: string; gstRateBps: number };
  seller: { gstMode: $Enums.GstRegistrationMode | null; gstStateCode: string };
  address: Prisma.AddressGetPayload<object>;
  zone: { code: string; deliveryFeeMinor: bigint };
  closeAt: Date;
}

function mapCartError(error: unknown): never {
  if (error instanceof TotalMismatchError) {
    throw new MoneyError('TOTAL_MISMATCH', 409, 'The total changed. Review the new total and confirm again.', {
      expectedTotalMinor: Number(error.expectedMinor),
      receivedTotalMinor: Number(error.receivedMinor),
    });
  }
  if (error instanceof CartValidationError) {
    const details = { violations: error.violations.map((v) => ({ code: v.code, tierId: v.tierId ?? null, limit: v.limit ?? null })) };
    if (error.code === 'SOLD_OUT') throw new MoneyError('SOLD_OUT', 409, 'Not enough units are left in this batch.', details);
    if (error.code === 'PER_BUYER_LIMIT_EXCEEDED') throw new MoneyError('PER_BUYER_LIMIT_EXCEEDED', 422, 'This exceeds the per-buyer limit for the batch.', details);
    if (error.code === 'PREORDER_TOTAL_LIMIT_EXCEEDED') {
      throw new MoneyError('SEMANTIC_VALIDATION_ERROR', 422, 'Pre-orders in this batch are limited to a smaller total.', details);
    }
    throw new MoneyError('VALIDATION_ERROR', 400, error.message, details);
  }
  throw error;
}

async function loadPricingContext(ctx: MoneyContext, db: MoneyTx | MoneyContext['db'], buyerUserId: string, input: Pick<CheckoutInput, 'batchId' | 'termsVersionId' | 'addressId'>): Promise<PricingContext> {
  const now = ctx.now();
  const batch = await loadBatch(db as MoneyTx, input.batchId);
  const terms = batch.currentTerms;
  if (batch.status !== 'LIVE' || now.getTime() < terms.opensAt.getTime()) throw new MoneyError('BATCH_NOT_LIVE', 409, 'This batch is not taking pre-orders.');
  const closeAt = closeAtOf(batch, terms);
  if (now.getTime() >= closeAt.getTime()) throw new MoneyError('BATCH_CLOSED', 409, 'This batch has closed.');
  if (input.termsVersionId !== batch.currentTermsVersionId) {
    throw new MoneyError('TERMS_VERSION_MISMATCH', 409, 'The batch terms changed. Review the current terms.', { currentTermsVersionId: batch.currentTermsVersionId });
  }
  if (batch.paymentMode !== 'HELD_UPFRONT') throw semantic('This batch does not take payment at checkout.');
  const [tiers, product, seller, address, zones] = await Promise.all([
    db.batchTier.findMany({ where: { termsVersionId: terms.id }, include: { variant: { select: { productId: true, shippingWeightGrams: true } } }, orderBy: { sortOrder: 'asc' } }),
    db.product.findUniqueOrThrow({ where: { id: batch.productId }, select: { title: true, hsnCode: true, gstRateBps: true } }),
    db.sellerProfile.findUnique({ where: { organisationId: batch.organisationId }, select: { gstMode: true, gstStateCode: true } }),
    db.address.findFirst({ where: { id: input.addressId, userId: buyerUserId, deletedAt: null } }),
    db.batchDeliveryZone.findMany({ where: { termsVersionId: terms.id } }),
  ]);
  if (!address) throw notFound('Address');
  if (!seller) throw semantic('The seller cannot take pre-orders yet.');
  const zone = resolveZone(zones, address);
  if (!zone) throw new MoneyError('NOT_DELIVERABLE', 422, 'This batch does not deliver to that address.', { pincode: address.pincode });
  if (seller.gstMode === 'UNREGISTERED_ENROLLED' && address.stateCode !== seller.gstStateCode) {
    // I-11: an unregistered (enrolled) seller may only supply within its home state.
    throw new MoneyError('NOT_DELIVERABLE', 422, 'This seller can only deliver within its home state.', { sellerState: seller.gstStateCode });
  }
  return { batch, tiers, product, seller, address, zone, closeAt };
}

function priceFor(pc: PricingContext, items: CheckoutLineInput[], existing?: { byTier: Record<string, number>; units: number }, maxItemsLeft?: Record<string, number>) {
  const registered = pc.seller.gstMode === 'REGULAR';
  const cart = priceCart({
    tiers: pc.tiers.map((t) => ({
      id: t.id,
      priceMinor: t.priceMinor,
      unitsPerItem: t.unitsPerItem,
      maxQtyPerBuyer: maxItemsLeft?.[t.id] !== undefined ? Math.min(t.maxQtyPerBuyer, (existing?.byTier[t.id] ?? 0) + (maxItemsLeft[t.id] ?? 0)) : t.maxQtyPerBuyer,
      gstRateBps: registered ? pc.product.gstRateBps : 0,
    })),
    lines: items,
    deliveryFeeMinor: pc.zone.deliveryFeeMinor,
    ...(existing ? { buyerExistingQtyByTier: existing.byTier, buyerExistingUnits: existing.units } : {}),
    maxUnitsPerBuyer: pc.batch.currentTerms.maxUnitsPerBuyer,
    maxPreorderTotalMinor: pc.batch.currentTerms.maxPreorderTotalMinor,
  });
  const deliveryTax = registered ? splitInclusiveTax(pc.zone.deliveryFeeMinor, pc.product.gstRateBps).taxMinor : 0n;
  const includedGstMinor = cart.lines.reduce((acc, l) => acc + l.taxMinor, 0n) + deliveryTax;
  return { cart, includedGstMinor };
}

/** `POST /checkout/quote`: prices the cart for this buyer without reserving anything. */
export async function quoteCheckout(ctx: MoneyContext, buyerUserId: string, input: Pick<CheckoutInput, 'batchId' | 'termsVersionId' | 'addressId' | 'items'>) {
  const pc = await loadPricingContext(ctx, ctx.db, buyerUserId, input);
  const existing = await buyerHoldings(ctx.db as unknown as MoneyTx, pc.batch.id, buyerUserId);
  try {
    const { cart, includedGstMinor } = priceFor(pc, input.items, existing);
    return {
      itemsSubtotalMinor: Number(cart.itemsSubtotalMinor),
      deliveryFeeMinor: Number(cart.deliveryFeeMinor),
      includedGstMinor: Number(includedGstMinor),
      totalMinor: Number(cart.totalMinor),
      units: cart.units,
      deliveryZoneCode: pc.zone.code,
      termsVersionId: pc.batch.currentTerms.id,
      termsChecksumSha256: pc.batch.currentTerms.checksumSha256 ?? '',
    };
  } catch (error) {
    mapCartError(error);
  }
}

async function buyerHoldings(tx: MoneyTx, batchId: string, buyerUserId: string): Promise<{ byTier: Record<string, number>; units: number }> {
  const held = await tx.preorderItem.findMany({
    where: { preorder: { batchId, buyerUserId, status: { in: [...CAPACITY_HOLDING_PREORDER_STATUSES] }, riskStatus: { not: 'VOIDED' } } },
    select: { tierId: true, quantity: true, unitsPerItem: true },
  });
  const byTier: Record<string, number> = {};
  let units = 0;
  for (const item of held) {
    byTier[item.tierId] = (byTier[item.tierId] ?? 0) + item.quantity;
    units += item.quantity * item.unitsPerItem;
  }
  return { byTier, units };
}

/** Order-level on-hold transfers: the total split A/B/C by the terms' release policy (largest remainder, exact). */
export function transferPlan(totalMinor: bigint, terms: { advanceBps: number; dispatchBps: number; holdbackBps: number }, linkedAccountRef: string): TransferPlanLine[] {
  const [a = 0n, b = 0n, c = 0n] = allocateMinor(totalMinor, [terms.advanceBps, terms.dispatchBps, terms.holdbackBps]);
  const lines: TransferPlanLine[] = [];
  if (a > 0n) lines.push({ tranche: 'A', amountMinor: a, linkedAccountRef });
  if (b > 0n) lines.push({ tranche: 'B', amountMinor: b, linkedAccountRef });
  if (c > 0n) lines.push({ tranche: 'C', amountMinor: c, linkedAccountRef });
  return lines;
}

const checkoutKey = (buyerUserId: string, key: string) => `checkout:${sha256Hex(`${buyerUserId}:${key}`)}`;

async function existingCheckout(ctx: MoneyContext, preorderKey: string, buyerUserId: string): Promise<CheckoutResult | null> {
  const existing = await ctx.db.preorder.findUnique({ where: { idempotencyKey: preorderKey }, select: { id: true } });
  return existing ? checkoutResult(ctx, existing.id, buyerUserId) : null;
}

/**
 * `POST /checkout/preorders` (Plan 02 §5.2–5.3, §11.5). Reserves units for the TTL from env and
 * opens a provider order with order-level on-hold transfers to the seller's linked account.
 * Capacity (I-4) is taken with one atomic conditional UPDATE; per-buyer limits are serialized per
 * (batch, buyer) with an advisory lock. Idempotent on the Idempotency-Key.
 */
export async function createCheckout(ctx: MoneyContext, actor: MoneyActor & { userId: string }, input: CheckoutInput, idempotencyKey: string): Promise<CheckoutResult> {
  const buyerUserId = actor.userId;
  const preorderKey = checkoutKey(buyerUserId, idempotencyKey);
  const replay = await existingCheckout(ctx, preorderKey, buyerUserId);
  if (replay) return replay;

  const pc = await loadPricingContext(ctx, ctx.db, buyerUserId, input);
  const isMember = ctx.riskProfiles
    ? await ctx.riskProfiles.isOrgMember(buyerUserId, pc.batch.organisationId)
    : (await ctx.db.membership.count({ where: { organisationId: pc.batch.organisationId, userId: buyerUserId, status: 'ACTIVE' } })) > 0;
  if (isMember) {
    await ctx.db.riskSignal.create({
      data: { subjectType: 'USER', subjectId: buyerUserId, batchId: pc.batch.id, code: 'SELLER_MEMBER_PURCHASE', score: 100, details: { blocked: true } },
    });
    throw forbiddenMoney('SELLER_MEMBER_PURCHASE', 'Members of the seller team cannot pre-order from their own batch.');
  }
  const linked = await ctx.db.providerLinkedAccount.findFirst({
    where: { organisationId: pc.batch.organisationId, provider: ctx.provider.name, status: 'ACTIVATED' },
    orderBy: { activatedAt: 'desc' },
  });
  if (!linked) throw semantic('The seller cannot accept payments yet.');

  // Fail fast before talking to the provider (the authoritative checks repeat under locks).
  let priced: ReturnType<typeof priceFor>;
  try {
    priced = priceFor(pc, input.items, await buyerHoldings(ctx.db as unknown as MoneyTx, pc.batch.id, buyerUserId));
    assertConfirmTotal(priced.cart, input.confirmTotalMinor);
  } catch (error) {
    mapCartError(error);
  }
  const remaining = (pc.batch.maxUnits ?? pc.batch.currentTerms.maxUnits) - pc.batch.committedUnits - pc.batch.reservedUnits;
  if (priced.cart.units > remaining) throw new MoneyError('SOLD_OUT', 409, 'Not enough units are left in this batch.');

  const now = ctx.now();
  const preorderId = randomUUID();
  const number = `HL-PO-${istYearSuffix(now)}-${randomDocumentDigits(9)}`;
  const expiresAt = addMinutes(now, ctx.config.reservationTtlMinutes);
  let order;
  try {
    order = await ctx.provider.createOrder({
      amountMinor: priced.cart.totalMinor,
      currency: pc.batch.currency,
      receipt: number,
      idempotencyKey: preorderKey,
      notes: { preorderId, batchId: pc.batch.id, preorderNumber: number },
      transfers: transferPlan(priced.cart.totalMinor, pc.batch.currentTerms, linked.providerAccountId),
    });
  } catch (error) {
    if (error instanceof ProviderError) throw upstream('The payment provider is unavailable. Please try again.', { providerCode: error.code });
    throw error;
  }

  await inTx(ctx.db, async (tx) => {
    await advisoryLock(tx, `checkout:${pc.batch.id}:${buyerUserId}`);
    const again = await tx.preorder.findUnique({ where: { idempotencyKey: preorderKey }, select: { id: true } });
    if (again) return;
    const batch = await tx.batch.findUniqueOrThrow({ where: { id: pc.batch.id }, select: { status: true, scheduledCloseAt: true, currentTermsVersionId: true } });
    if (batch.status !== 'LIVE') throw new MoneyError('BATCH_NOT_LIVE', 409, 'This batch is not taking pre-orders.');
    if (batch.currentTermsVersionId !== input.termsVersionId) throw new MoneyError('TERMS_VERSION_MISMATCH', 409, 'The batch terms changed. Review the current terms.');
    if (ctx.now().getTime() >= closeAtOf(batch, pc.batch.currentTerms).getTime()) throw new MoneyError('BATCH_CLOSED', 409, 'This batch has closed.');

    const limitedTiers = pc.tiers.filter((t) => t.maxItems !== null && input.items.some((i) => i.tierId === t.id));
    const maxItemsLeft: Record<string, number> = {};
    for (const tier of limitedTiers) {
      await tx.$queryRaw`SELECT id FROM public.batch_tiers WHERE id = ${tier.id}::uuid FOR UPDATE`;
      const sold = await tx.preorderItem.aggregate({
        where: { tierId: tier.id, preorder: { status: { in: [...CAPACITY_HOLDING_PREORDER_STATUSES] }, riskStatus: { not: 'VOIDED' } } },
        _sum: { quantity: true },
      });
      maxItemsLeft[tier.id] = Math.max(0, (tier.maxItems ?? 0) - (sold._sum.quantity ?? 0));
      const wanted = input.items.find((i) => i.tierId === tier.id)?.quantity ?? 0;
      if (wanted > (maxItemsLeft[tier.id] ?? 0)) throw new MoneyError('SOLD_OUT', 409, 'That option is sold out.', { tierId: tier.id });
    }
    let locked: ReturnType<typeof priceFor>;
    try {
      locked = priceFor(pc, input.items, await buyerHoldings(tx, pc.batch.id, buyerUserId));
      assertConfirmTotal(locked.cart, input.confirmTotalMinor);
    } catch (error) {
      mapCartError(error);
    }
    const maxUnits = pc.batch.maxUnits ?? pc.batch.currentTerms.maxUnits;
    const reserved = await tx.$executeRaw`
      UPDATE public.batches SET reserved_units = reserved_units + ${locked.cart.units}, updated_at = now()
      WHERE id = ${pc.batch.id}::uuid AND status = 'LIVE' AND committed_units + reserved_units + ${locked.cart.units} <= ${maxUnits}`;
    if (reserved !== 1) throw new MoneyError('SOLD_OUT', 409, 'Not enough units are left in this batch.');

    const address = pc.address;
    await tx.preorder.create({
      data: {
        id: preorderId,
        number,
        batchId: pc.batch.id,
        organisationId: pc.batch.organisationId,
        termsVersionId: pc.batch.currentTerms.id,
        termsChecksumSha256: pc.batch.currentTerms.checksumSha256 ?? sha256Hex(pc.batch.currentTerms.id),
        buyerUserId,
        addressId: address.id,
        shippingAddressSnapshot: {
          name: address.name,
          phoneE164: address.phoneE164,
          line1: address.line1,
          line2: address.line2,
          landmark: address.landmark,
          city: address.city,
          district: address.district,
          stateCode: address.stateCode,
          pincode: address.pincode,
        },
        deliveryZoneCode: pc.zone.code,
        buyerStateCode: address.stateCode,
        status: 'PENDING_PAYMENT',
        currency: pc.batch.currency,
        itemsSubtotalMinor: locked.cart.itemsSubtotalMinor,
        deliveryFeeMinor: locked.cart.deliveryFeeMinor,
        totalMinor: locked.cart.totalMinor,
        units: locked.cart.units,
        reservationExpiresAt: expiresAt,
        attribution: (input.attribution ?? {}) as Prisma.InputJsonValue,
        publicDisplayConsent: input.publicDisplayConsent ?? false,
        idempotencyKey: preorderKey,
        items: {
          create: locked.cart.lines.map((line) => {
            const tier = pc.tiers.find((t) => t.id === line.tierId);
            if (!tier) throw notFound('Tier');
            return {
              tierId: tier.id,
              variantId: tier.variantId,
              quantity: line.quantity,
              unitsPerItem: tier.unitsPerItem,
              unitPriceMinor: line.unitPriceMinor,
              lineTotalMinor: line.lineTotalMinor,
              currency: pc.batch.currency,
              hsnCode: pc.product.hsnCode,
              gstRateBps: pc.product.gstRateBps,
            };
          }),
        },
      },
    });
    await tx.payment.create({
      data: {
        purpose: 'PREORDER',
        organisationId: pc.batch.organisationId,
        preorderId,
        provider: ctx.provider.name,
        providerOrderId: order.providerOrderId,
        amountMinor: locked.cart.totalMinor,
        currency: pc.batch.currency,
        status: 'CREATED',
        idempotencyKey: `pay:${preorderKey}`.slice(0, 128),
      },
    });
    await appendOutbox(tx, {
      eventType: 'preorder.created',
      aggregateId: preorderId,
      payload: { preorderId, batchId: pc.batch.id, totalMinor: Number(locked.cart.totalMinor), attribution: input.attribution ?? null },
    });
    await audit(tx, actor, {
      organisationId: pc.batch.organisationId,
      action: 'preorder.created',
      resourceType: 'Preorder',
      resourceId: preorderId,
      metadata: { batchId: pc.batch.id, totalMinor: Number(locked.cart.totalMinor), units: locked.cart.units, providerOrderId: order.providerOrderId },
    });
  });
  const result = await existingCheckout(ctx, preorderKey, buyerUserId);
  if (!result) throw conflict('The checkout could not be completed.');
  return result;
}

/** Response for a (new or replayed) checkout. */
export async function checkoutResult(ctx: MoneyContext, preorderId: string, buyerUserId: string): Promise<CheckoutResult> {
  const preorder = await buyerPreorderDto(ctx, preorderId, buyerUserId);
  const payment = await ctx.db.payment.findFirst({
    where: { preorderId, NOT: { idempotencyKey: { startsWith: 'late:' } } },
    orderBy: { createdAt: 'asc' },
  });
  const buyer = await ctx.db.user.findUnique({ where: { id: buyerUserId }, select: { phoneE164: true, emailNormalized: true } });
  const open = payment && (payment.status === 'CREATED' || payment.status === 'AUTHORIZED') && AWAITING_PAYMENT_STATUSES.includes(preorder.status);
  const expiresAt = preorder.reservationExpiresAt;
  const providerCheckout =
    payment && open && expiresAt
      ? {
          provider: payment.provider,
          providerOrderId: payment.providerOrderId,
          keyId: ctx.provider.publishableKeyId ?? '',
          amountMinor: Number(payment.amountMinor),
          currency: payment.currency as ProviderCheckoutDto['currency'],
          description: `HunchLabs · ${preorder.batch.productTitle} · Batch #${preorder.batch.number}`.slice(0, 255),
          receipt: preorder.number.slice(0, 40),
          prefill: { ...(buyer?.phoneE164 ? { contactE164: buyer.phoneE164 } : {}), ...(buyer?.emailNormalized ? { email: buyer.emailNormalized } : {}) },
          expiresAt,
        }
      : null;
  return {
    preorder,
    providerCheckout,
    reservationExpiresAt: expiresAt,
    payment: providerCheckout
      ? { provider: providerCheckout.provider, providerOrderId: providerCheckout.providerOrderId, amountMinor: providerCheckout.amountMinor, currency: providerCheckout.currency, keyId: providerCheckout.keyId || null }
      : null,
  };
}

/**
 * `POST /checkout/preorders/:id/payment-callback`: the browser's handoff. Advisory only: the
 * signature is verified, then the payment is read back from the provider API (never from the
 * client) so confirmation does not wait for the webhook. The webhook remains the source of truth.
 */
export async function handlePaymentCallback(
  ctx: MoneyContext,
  buyerUserId: string,
  preorderId: string,
  input: { providerOrderId: string; providerPaymentId: string; signature: string },
): Promise<{ preorderId: string; paymentStatus: $Enums.PaymentStatus; confirmed: boolean }> {
  const preorder = await ctx.db.preorder.findFirst({ where: { id: preorderId, buyerUserId }, select: { id: true } });
  if (!preorder) throw notFound('Pre-order');
  const payment = await ctx.db.payment.findFirst({ where: { preorderId, providerOrderId: input.providerOrderId, NOT: { idempotencyKey: { startsWith: 'late:' } } } });
  if (!payment) throw notFound('Payment');
  if (!ctx.provider.verifyPaymentSignature(input)) throw new MoneyError('VALIDATION_ERROR', 400, 'The payment signature is not valid.');
  try {
    let providerPayment = await ctx.provider.fetchPayment(input.providerPaymentId);
    if (providerPayment.providerOrderId !== input.providerOrderId) throw new MoneyError('VALIDATION_ERROR', 400, 'The payment does not belong to this order.');
    if (providerPayment.status === 'authorized') {
      providerPayment = await ctx.provider.capturePayment(providerPayment.providerPaymentId, providerPayment.amountMinor, providerPayment.currency);
    }
    if (providerPayment.status === 'captured') {
      const transfers = await ctx.provider.listPaymentTransfers(providerPayment.providerPaymentId);
      await applyCapture(ctx, { providerPayment, transfers, requestId: `callback:${preorderId}` });
    }
  } catch (error) {
    if (error instanceof MoneyError && error.code === 'VALIDATION_ERROR') throw error;
    ctx.logger.warn('payment callback sync deferred to webhook', { preorderId, error: (error as Error).message });
  }
  const fresh = await ctx.db.payment.findUniqueOrThrow({ where: { id: payment.id }, select: { status: true } });
  const status = await ctx.db.preorder.findUniqueOrThrow({ where: { id: preorderId }, select: { status: true } });
  return { preorderId, paymentStatus: fresh.status, confirmed: !AWAITING_PAYMENT_STATUSES.includes(status.status) && status.status !== 'EXPIRED' };
}

/**
 * Dev-only mock checkout completion (`POST /dev/mock-payments/:providerOrderId/complete`):
 * the mock "pays", returns the signed handler triple and pushes the signed webhooks through the
 * normal inbox. Refused unless PAYMENT_PROVIDER=mock outside hosted environments.
 */
export async function completeMockPayment(
  ctx: MoneyContext,
  providerOrderId: string,
  outcome: 'success' | 'failure',
  options: { processInline?: boolean } = {},
): Promise<{ providerOrderId: string; providerPaymentId: string; signature: string }> {
  if (!(ctx.provider instanceof MockPaymentProvider) || ctx.config.provider.hosted) throw notFound('Route');
  const mock = ctx.provider;
  const result = mock.simulatePayment(providerOrderId, { outcome: outcome === 'success' ? 'success' : 'declined' });
  for (const delivery of mock.takeWebhooks()) {
    const intake = await receiveWebhook(ctx, { provider: mock.name, rawBody: delivery.rawBody, headers: delivery.headers });
    if (options.processInline !== false && intake.paymentEventId) await processPaymentEvent(ctx, intake.paymentEventId);
  }
  return { providerOrderId, providerPaymentId: result.payment.providerPaymentId, signature: result.signature };
}

/**
 * `POST /me/preorders/:id/cancel` (§5.5): free before closeAt. A paid pre-order gets a full
 * refund (goods + delivery); an unpaid reservation is simply released.
 */
export async function cancelPreorderByBuyer(
  ctx: MoneyContext,
  actor: MoneyActor & { userId: string },
  preorderId: string,
  input: { reason: string; note?: string },
): Promise<BuyerPreorderDto> {
  const head = await ctx.db.preorder.findFirst({ where: { id: preorderId, buyerUserId: actor.userId }, select: { batchId: true } });
  if (!head) throw notFound('Pre-order');
  const now = ctx.now();
  await inTx(ctx.db, async (tx) => {
    const batch = await lockBatch(tx, head.batchId);
    await lockRow(tx, 'preorders', preorderId);
    const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: preorderId } });
    const reason = `${input.reason}${input.note ? `: ${input.note}` : ''}`.slice(0, 500);
    if (AWAITING_PAYMENT_STATUSES.includes(preorder.status)) {
      await expireReservationInTx(tx, preorder, now, 'CANCELLED_BY_BUYER');
    } else {
      const blockers = preorderBuyerCancelBlockers({ preorderStatus: preorder.status, batchStatus: batch.status, now, closeAt: closeAtOf(batch, batch.currentTerms) });
      if (blockers.length > 0) throw conflict('This pre-order can no longer be cancelled.', { blockers });
      await refundPreorderInTx(tx, preorder, { reason: 'BUYER_CANCELLED', initiatedBy: 'BUYER', now, cancelReason: reason });
      await appendOutbox(tx, { eventType: 'preorder.cancelled', aggregateId: preorderId, payload: { preorderId, batchId: preorder.batchId } });
    }
    await audit(tx, actor, { organisationId: preorder.organisationId, action: 'preorder.cancelled_by_buyer', resourceType: 'Preorder', resourceId: preorderId, reason });
  });
  return buyerPreorderDto(ctx, preorderId, actor.userId);
}

/** Releases an unpaid reservation (expiry, buyer cancel, batch close). Caller holds batch + pre-order locks. */
export async function expireReservationInTx(
  tx: MoneyTx,
  preorder: { id: string; status: $Enums.PreorderStatus; units: number; batchId: string },
  now: Date,
  failureCode = 'RESERVATION_EXPIRED',
): Promise<void> {
  if (preorder.status === 'PAYMENT_FAILED' || preorder.status === 'PENDING_PAYMENT') {
    await transitionPreorder(tx, preorder, 'EXPIRED', { cancelledAt: now });
    await releaseReservedUnits(tx, preorder.batchId, preorder.units);
  }
  const payments = await tx.payment.findMany({ where: { preorderId: preorder.id, status: { in: ['CREATED', 'AUTHORIZED'] }, NOT: { idempotencyKey: { startsWith: 'late:' } } } });
  for (const payment of payments) await transitionPayment(tx, payment, 'FAILED', { failedAt: now, failureCode: payment.failureCode ?? failureCode });
}

/**
 * Worker sweep: expires PENDING_PAYMENT/PAYMENT_FAILED reservations past their TTL. Before
 * expiring, the provider is asked whether the order was actually paid (missed webhook safety
 * net) — a captured payment confirms the pre-order instead.
 */
export async function sweepExpiredReservations(ctx: MoneyContext, options: { limit?: number } = {}): Promise<{ expired: number; confirmed: number }> {
  const now = ctx.now();
  const due = await ctx.db.preorder.findMany({
    where: { status: { in: AWAITING_PAYMENT_STATUSES }, reservationExpiresAt: { lt: now } },
    orderBy: { reservationExpiresAt: 'asc' },
    take: options.limit ?? 200,
    select: { id: true, batchId: true },
  });
  let expired = 0;
  let confirmed = 0;
  for (const row of due) {
    const payment = await ctx.db.payment.findFirst({ where: { preorderId: row.id, status: { in: ['CREATED', 'AUTHORIZED'] }, NOT: { idempotencyKey: { startsWith: 'late:' } } } });
    if (payment) {
      try {
        const attempts = await ctx.provider.listOrderPayments(payment.providerOrderId);
        const captured = attempts.find((p) => p.status === 'captured');
        if (captured) {
          const transfers = await ctx.provider.listPaymentTransfers(captured.providerPaymentId);
          if ((await applyCapture(ctx, { providerPayment: captured, transfers, requestId: `reservation-sweep:${row.id}` })) === 'CONFIRMED') confirmed += 1;
          continue;
        }
      } catch (error) {
        ctx.logger.warn('provider check before expiry failed', { preorderId: row.id, error: (error as Error).message });
        continue;
      }
    }
    await inTx(ctx.db, async (tx) => {
      await lockRow(tx, 'batches', row.batchId);
      await lockRow(tx, 'preorders', row.id);
      const preorder = await tx.preorder.findUniqueOrThrow({ where: { id: row.id } });
      if (!AWAITING_PAYMENT_STATUSES.includes(preorder.status)) return;
      await expireReservationInTx(tx, preorder, now);
      expired += 1;
    });
  }
  return { expired, confirmed };
}

export type { CheckoutBatch };
