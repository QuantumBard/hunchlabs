import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';
import {
  addressSchema,
  adminQueueItemSchema,
  batchSchema,
  advanceAvailabilitySchema,
  batchStatementSchema,
  bulkShipmentsResultSchema,
  buyerPreorderSchema,
  checkoutQuoteSchema,
  dispatchManifestSchema,
  paymentStatusResponseSchema,
  refundSchema,
  shipmentSchema,
} from '@hunchlabs/contracts';
import { PrismaClient } from '@hunchlabs/database';
import { applyAmendmentDefaults, evaluateBatchClose, MockPaymentProvider, type MoneyContext, requestAdvance, sweepPaymentEvents } from '@hunchlabs/money';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type DevKeyPair, type DevTokenClaims, generateDevKeyPair, mintDevToken, writeDevKeys } from '../../scripts/dev-auth';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { loadApiEnv } from '../../src/config/api-config.module';
import { MONEY_CONTEXT } from '../../src/modules/payments/money.providers';

const TERMS = DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService;
const PRIVACY = DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice;
const STAFF_DOMAIN = 'hunchlabs.test';
const DAY = 86_400_000;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const tag = () => randomBytes(4).toString('hex');
const randomPhone = () => `+9198${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;

describe('money API: checkout, webhooks, buyer pre-orders, seller finance, admin queues (integration)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let keys: DevKeyPair;
  let keysDir: string;
  let money: MoneyContext;
  const http = () => request(app.getHttpServer());

  interface TestUser {
    id: string;
    email: string;
    phone: string;
    auth: (claims?: Partial<DevTokenClaims>) => Promise<string>;
  }

  async function user(options: { label?: string; email?: string; staffRole?: 'FINANCE' | 'MODERATOR'; sellerAccess?: boolean; phoneVerified?: boolean } = {}): Promise<TestUser> {
    const id = randomUUID();
    const phone = randomPhone();
    const email = options.email ?? `${options.label ?? 'buyer'}.${id.slice(0, 8)}@example.in`;
    await db.user.create({
      data: {
        id,
        authSubjectId: id,
        name: options.label ?? 'Test Buyer',
        phoneE164: phone,
        phoneVerifiedAt: options.phoneVerified === false ? null : new Date(),
        emailNormalized: email,
        emailVerifiedAt: new Date(),
        ageConfirmedAt: new Date(),
        status: 'ACTIVE',
        sellerAccessGrantedAt: options.sellerAccess ? new Date() : null,
        consentRecords: {
          create: [
            { subjectType: 'USER', subjectId: id, purpose: 'terms_of_service', action: 'GRANTED', noticeVersion: TERMS, surface: 'test' },
            { subjectType: 'USER', subjectId: id, purpose: 'privacy_notice', action: 'GRANTED', noticeVersion: PRIVACY, surface: 'test' },
          ],
        },
      },
    });
    if (options.staffRole) await db.platformRoleAssignment.create({ data: { userId: id, role: options.staffRole, grantedById: id, reason: 'test fixture' } });
    const staff = Boolean(options.staffRole);
    const auth = async (claims: Partial<DevTokenClaims> = {}) =>
      `Bearer ${await mintDevToken(keys.privateJwk, { sub: id, phone, email, ...(staff ? { provider: 'google', aal: 'aal2' } : {}), ...claims })}`;
    return { id, email, phone, auth };
  }

  /** A LIVE batch of a verified seller: one 49,000 tier, a KA zone, an activated mock linked account. */
  async function seedBatch(owner: TestUser) {
    const s = tag();
    const org = await db.organisation.create({ data: { displayName: `Maker ${s}`, slug: `maker-${s}`, createdById: owner.id }, select: { id: true } });
    await db.membership.create({ data: { organisationId: org.id, userId: owner.id, role: 'OWNER' } });
    await db.sellerProfile.create({
      data: {
        organisationId: org.id,
        legalEntityType: 'PRIVATE_LIMITED',
        legalName: `Maker ${s} Private Limited`,
        gstMode: 'REGULAR',
        gstStateCode: 'KA',
        tier: 'NEW',
        supportEmail: `support-${s}@example.in`,
        supportPhoneE164: randomPhone(),
        verificationStatus: 'VERIFIED',
        verifiedAt: new Date(),
      },
    });
    const category = await db.category.create({ data: { slug: `money-${s}`, name: `Money ${s}` }, select: { id: true } });
    const product = await db.product.create({
      data: {
        organisationId: org.id,
        categoryId: category.id,
        slug: `crackers-${s}`,
        title: 'Millet crackers',
        brandName: 'Maker',
        shortDescription: 'Crunchy',
        description: 'Baked millet crackers',
        hsnCode: '19059090',
        gstRateBps: 500,
        manufacturerName: 'Maker',
        manufacturerAddress: 'Bengaluru',
        createdById: owner.id,
      },
      select: { id: true },
    });
    const variant = await db.productVariant.create({
      data: { organisationId: org.id, productId: product.id, sku: `SKU-${s}`, name: '10-pack', netQuantityValue: 10, netQuantityUnit: 'PIECE', mrpMinor: 60_000n, shippingWeightGrams: 500, lengthMm: 200, widthMm: 100, heightMm: 50 },
      select: { id: true },
    });
    const book = await db.priceBook.create({ data: { code: `fees-${s}`, version: 1, effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdById: owner.id, status: 'ACTIVE' }, select: { id: true } });
    const batch = await db.batch.create({
      data: { organisationId: org.id, productId: product.id, number: 1, publicCode: s.toUpperCase(), createdById: owner.id, status: 'LIVE', paymentMode: 'HELD_UPFRONT', maxUnits: 10_000, openedAt: new Date() },
      select: { id: true },
    });
    const now = Date.now();
    const terms = await db.batchTermsVersion.create({
      data: {
        batchId: batch.id,
        organisationId: org.id,
        major: 1,
        minor: 0,
        targetCapitalMinor: 98_000n,
        moqUnits: 1,
        maxUnits: 10_000,
        maxUnitsPerBuyer: 50,
        opensAt: new Date(now - DAY),
        cutoffAt: new Date(now + 7 * DAY),
        estProductionStartAt: new Date(now + 8 * DAY),
        estDispatchFrom: new Date(now + 17 * DAY),
        estDispatchBy: new Date(now + 27 * DAY),
        dispatchDeadlineAt: new Date(now + 52 * DAY),
        refundPolicyCode: 'STANDARD',
        returnPolicyCode: 'STANDARD',
        advanceBps: 3000,
        dispatchBps: 6000,
        holdbackBps: 1000,
        maxPreorderTotalMinor: 1_000_000n,
        platformFeeBookId: book.id,
        platformFeeBookVersion: 1,
        commissionBps: 600,
        buyerTermsDocVersion: '2026-12',
      },
      select: { id: true },
    });
    const tier = await db.batchTier.create({
      data: { termsVersionId: terms.id, batchId: batch.id, organisationId: org.id, variantId: variant.id, code: 'P10', label: '10-pack', unitsPerItem: 10, priceMinor: 49_000n, mrpMinor: 60_000n, maxQtyPerBuyer: 5 },
      select: { id: true },
    });
    await db.batchDeliveryZone.create({
      data: { termsVersionId: terms.id, batchId: batch.id, organisationId: org.id, code: 'KA', label: 'Karnataka', rule: { states: ['KA'] }, deliveryFeeMinor: 0n, estTransitDays: 3 },
    });
    await db.batchTermsVersion.update({ where: { id: terms.id }, data: { status: 'PUBLISHED', publishedAt: new Date(), checksumSha256: sha256(terms.id) } });
    await db.batch.update({ where: { id: batch.id }, data: { currentTermsVersionId: terms.id, publishedAt: new Date() } });
    const account = await db.payoutAccount.create({
      data: { organisationId: org.id, accountHolderName: `Maker ${s} Private Limited`, accountNumberEnc: new Uint8Array(randomBytes(40)), accountLast4: '9012', ifsc: 'HDFC0001234', status: 'VERIFIED', isPrimary: true, verifiedAt: new Date(), createdById: owner.id },
      select: { id: true },
    });
    await db.providerLinkedAccount.create({
      data: { organisationId: org.id, provider: 'mock', providerAccountId: `acc_mock_${s}`, status: 'ACTIVATED', payoutAccountId: account.id, activatedAt: new Date() },
    });
    return { organisationId: org.id, batchId: batch.id, termsVersionId: terms.id, tierId: tier.id };
  }

  const address = (buyer: TestUser) => ({ name: 'Asha Kulkarni', phoneE164: buyer.phone, line1: '12 MG Road', city: 'Bengaluru', stateCode: 'KA', pincode: '560001' });

  let owner: TestUser;
  let buyer: TestUser;
  let finance: TestUser;
  let seeded: Awaited<ReturnType<typeof seedBatch>>;
  let addressId: string;
  let preorderId: string;

  beforeAll(async () => {
    keysDir = mkdtempSync(join(tmpdir(), 'hl-api-money-'));
    keys = await generateDevKeyPair('money-test-key');
    const { jwksFile } = writeDevKeys(keysDir, keys);
    const env = loadApiEnv({
      NODE_ENV: 'test',
      APP_ENV: 'ci',
      DATABASE_URL: process.env.DATABASE_URL,
      ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key',
      AUTH_DEV_JWKS_FILE: jwksFile,
      ALLOWED_ORIGINS: 'http://localhost:3000',
      APP_BASE_URL: 'https://hunchlabs.test',
      API_BASE_URL: 'http://127.0.0.1:1',
      REDIS_URL: 'redis://127.0.0.1:1',
      STAFF_EMAIL_DOMAINS: STAFF_DOMAIN,
      PAYMENT_PROVIDER: 'mock',
      GIT_SHA: 'abc1234',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forEnv(env)] }).compile();
    app = moduleRef.createNestApplication({ logger: ['error'], rawBody: true });
    configureApp(app, env);
    await app.init();
    money = app.get<MoneyContext>(MONEY_CONTEXT);
    db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL! });
    await db.pincodeDirectory.upsert({ where: { pincode: '560001' }, update: { stateCode: 'KA' }, create: { pincode: '560001', district: 'Bengaluru Urban', stateCode: 'KA' } });
    owner = await user({ label: 'owner', sellerAccess: true });
    buyer = await user({ label: 'buyer' });
    finance = await user({ label: 'finance', email: `finance.${tag()}@${STAFF_DOMAIN}`, staffRole: 'FINANCE' });
    seeded = await seedBatch(owner);
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    rmSync(keysDir, { recursive: true, force: true });
  });

  it('runs on the mock provider', () => {
    expect(money.provider).toBeInstanceOf(MockPaymentProvider);
  });

  it('manages the address book (PIN must match the state; first address is the default)', async () => {
    const created = await http().post('/v1/me/addresses').set('Authorization', await buyer.auth()).send(address(buyer));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const dto = addressSchema.parse(created.body.data);
    expect(dto.isDefault).toBe(true);
    addressId = dto.id;
    const wrongState = await http().post('/v1/me/addresses').set('Authorization', await buyer.auth()).send({ ...address(buyer), stateCode: 'MH' });
    expect(wrongState.status).toBe(422);
    const second = await http().post('/v1/me/addresses').set('Authorization', await buyer.auth()).send({ ...address(buyer), line1: '44 Brigade Road' });
    expect(second.status).toBe(201);
    expect(second.body.data.isDefault).toBe(false);
    const patched = await http().patch(`/v1/me/addresses/${second.body.data.id}`).set('Authorization', await buyer.auth()).send({ landmark: 'Opposite the metro' });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect(patched.body.data.landmark).toBe('Opposite the metro');
    await http().delete(`/v1/me/addresses/${second.body.data.id}`).set('Authorization', await buyer.auth()).expect(204);
    const list = await http().get('/v1/me/addresses').set('Authorization', await buyer.auth()).expect(200);
    expect(list.body.data.map((a: { id: string }) => a.id)).toEqual([addressId]);
    // Another buyer cannot touch it.
    const stranger = await user({ label: 'stranger' });
    await http().patch(`/v1/me/addresses/${addressId}`).set('Authorization', await stranger.auth()).send({ landmark: 'x' }).expect(404);
  });

  it('quotes, reserves with an Idempotency-Key, pays through the mock, confirms via the callback', async () => {
    const cart = { batchId: seeded.batchId, termsVersionId: seeded.termsVersionId, items: [{ tierId: seeded.tierId, quantity: 1 }], addressId };
    const quote = await http().post('/v1/checkout/quote').set('Authorization', await buyer.auth()).send(cart);
    expect(quote.status, JSON.stringify(quote.body)).toBe(200);
    expect(checkoutQuoteSchema.parse(quote.body.data).totalMinor).toBe(49_000);

    const body = { ...cart, confirmTotalMinor: 49_000 };
    const noKey = await http().post('/v1/checkout/preorders').set('Authorization', await buyer.auth()).send(body);
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    const unverifiedBuyer = await user({ label: 'unverified', phoneVerified: false });
    const unverified = await http()
      .post('/v1/checkout/preorders')
      .set('Authorization', await unverifiedBuyer.auth({ phoneVerified: false }))
      .set('Idempotency-Key', `co-${tag()}`)
      .send(body);
    expect(unverified.status).toBe(403);
    const wrongTotal = await http().post('/v1/checkout/preorders').set('Authorization', await buyer.auth()).set('Idempotency-Key', `co-${tag()}`).send({ ...body, confirmTotalMinor: 48_000 });
    expect(wrongTotal.status).toBe(409);
    expect(wrongTotal.body.error.code).toBe('TOTAL_MISMATCH');

    const key = `co-${tag()}`;
    const created = await http().post('/v1/checkout/preorders').set('Authorization', await buyer.auth()).set('Idempotency-Key', key).send(body);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(buyerPreorderSchema.parse(created.body.data.preorder).status).toBe('PENDING_PAYMENT');
    expect(created.body.data.providerCheckout).toMatchObject({ provider: 'fake', amountMinor: 49_000, currency: 'INR' });
    expect(created.body.data.payment).toMatchObject({ provider: 'fake', amountMinor: 49_000 });
    preorderId = created.body.data.preorder.id;
    const replay = await http().post('/v1/checkout/preorders').set('Authorization', await buyer.auth()).set('Idempotency-Key', key).send(body);
    expect(replay.status).toBe(201);
    expect(replay.body.data.preorder.id).toBe(preorderId);
    expect(replay.body.data.payment.providerOrderId).toBe(created.body.data.payment.providerOrderId);

    const providerOrderId = created.body.data.payment.providerOrderId as string;
    const before = new Date(Date.now() - 1_000);
    const paid = await http().post(`/v1/dev/mock-payments/${providerOrderId}/complete`).set('Authorization', await buyer.auth()).send({ outcome: 'success' });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    expect(paid.body.data).toMatchObject({ providerOrderId, providerPaymentId: expect.any(String), signature: expect.any(String) });
    // The webhooks are in the inbox for the worker; nothing is applied yet.
    expect(await db.paymentEvent.count({ where: { provider: 'mock', status: 'RECEIVED', receivedAt: { gte: before } } })).toBeGreaterThan(0);
    expect((await db.preorder.findUniqueOrThrow({ where: { id: preorderId } })).status).toBe('PENDING_PAYMENT');

    const forged = await http()
      .post(`/v1/checkout/preorders/${preorderId}/payment-callback`)
      .set('Authorization', await buyer.auth())
      .send({ provider: 'fake', providerOrderId, providerPaymentId: paid.body.data.providerPaymentId, signature: 'f'.repeat(64) });
    expect(forged.status).toBe(400);
    const callback = await http()
      .post(`/v1/checkout/preorders/${preorderId}/payment-callback`)
      .set('Authorization', await buyer.auth())
      .send({ provider: 'fake', ...paid.body.data });
    expect(callback.status, JSON.stringify(callback.body)).toBe(200);
    expect(paymentStatusResponseSchema.parse(callback.body.data)).toEqual({ preorderId, paymentStatus: 'CAPTURED', confirmed: true });

    const detail = await http().get(`/v1/me/preorders/${preorderId}`).set('Authorization', await buyer.auth()).expect(200);
    expect(buyerPreorderSchema.parse(detail.body.data).status).toBe('CONFIRMED');
    const list = await http().get('/v1/me/preorders').set('Authorization', await buyer.auth()).expect(200);
    expect(list.body.page).toMatchObject({ hasMore: false });
    expect(list.body.data.map((p: { id: string }) => p.id)).toContain(preorderId);
    const documents = await http().get(`/v1/me/preorders/${preorderId}/documents`).set('Authorization', await buyer.auth()).expect(200);
    expect(documents.body.data).toEqual({ preorderId, documents: [] });
    // Someone else's pre-order is invisible.
    const stranger = await user({ label: 'stranger' });
    await http().get(`/v1/me/preorders/${preorderId}`).set('Authorization', await stranger.auth()).expect(404);

    // The worker later applies the inbox events: duplicates of what the callback did, harmless.
    await sweepPaymentEvents(money);
    expect((await db.preorder.findUniqueOrThrow({ where: { id: preorderId } })).paidMinor).toBe(49_000n);
    expect(await db.ledgerJournal.count({ where: { idempotencyKey: { startsWith: 'capture:' }, batchId: seeded.batchId } })).toBe(1);
  });

  it('verifies webhook signatures on the raw body and dedupes deliveries', async () => {
    const mock = money.provider as MockPaymentProvider;
    const second = await user({ label: 'webhook-buyer' });
    const created = await http().post('/v1/me/addresses').set('Authorization', await second.auth()).send(address(second)).expect(201);
    const checkout = await http()
      .post('/v1/checkout/preorders')
      .set('Authorization', await second.auth())
      .set('Idempotency-Key', `co-${tag()}`)
      .send({ batchId: seeded.batchId, termsVersionId: seeded.termsVersionId, items: [{ tierId: seeded.tierId, quantity: 1 }], addressId: created.body.data.id, confirmTotalMinor: 49_000 })
      .expect(201);
    mock.simulatePayment(checkout.body.data.payment.providerOrderId, { outcome: 'success' });
    const deliveries = mock.takeWebhooks();
    expect(deliveries.length).toBeGreaterThan(0);
    const send = (rawBody: Buffer, headers: Record<string, string>) => http().post('/v1/webhooks/payments/mock').set(headers).set('Content-Type', 'application/json').send(rawBody.toString('utf8'));
    for (const delivery of deliveries) {
      const first = await send(delivery.rawBody, delivery.headers);
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      expect(first.body.data).toEqual({ received: true, duplicate: false });
      expect((await send(delivery.rawBody, delivery.headers)).body.data).toEqual({ received: true, duplicate: true });
    }
    const tampered = Buffer.from(deliveries[0]!.rawBody.toString('utf8').replace('{', '{ '));
    expect((await send(tampered, deliveries[0]!.headers)).status).toBe(401);
    expect((await http().post('/v1/webhooks/payments/razorpay').set('Content-Type', 'application/json').send('{}')).status).toBeGreaterThanOrEqual(400);
    await sweepPaymentEvents(money);
    expect((await db.preorder.findUniqueOrThrow({ where: { id: checkout.body.data.preorder.id } })).status).toBe('CONFIRMED');
  });

  it('cancels before the close with idempotent replays', async () => {
    const path = `/v1/me/preorders/${preorderId}/cancel`;
    await http().post(path).set('Authorization', await buyer.auth()).send({ reason: 'CHANGED_MIND' }).expect(400);
    const key = `cancel-${tag()}`;
    const first = await http().post(path).set('Authorization', await buyer.auth()).set('Idempotency-Key', key).send({ reason: 'CHANGED_MIND' });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(buyerPreorderSchema.parse(first.body.data).status).toBe('REFUNDING');
    const replay = await http().post(path).set('Authorization', await buyer.auth()).set('Idempotency-Key', key).send({ reason: 'CHANGED_MIND' });
    expect(replay.status).toBe(200);
    expect(replay.body.data).toEqual(first.body.data);
    const reused = await http().post(path).set('Authorization', await buyer.auth()).set('Idempotency-Key', key).send({ reason: 'OTHER' });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    const again = await http().post(path).set('Authorization', await buyer.auth()).set('Idempotency-Key', `cancel-${tag()}`).send({ reason: 'CHANGED_MIND' });
    expect(again.status).toBe(409);
    expect(await db.refund.count({ where: { preorderId } })).toBe(1);
  });

  it('serves the seller statement and finance lists to members only', async () => {
    const asOwner = { Authorization: await owner.auth(), 'X-Organisation-Id': seeded.organisationId };
    const statement = await http().get(`/v1/batches/${seeded.batchId}/statement`).set(asOwner);
    expect(statement.status, JSON.stringify(statement.body)).toBe(200);
    expect(() => batchStatementSchema.parse(statement.body.data)).not.toThrow();
    for (const path of ['/v1/payouts', '/v1/platform-invoices', '/v1/tax-withholdings']) {
      const res = await http().get(path).set(asOwner);
      expect(res.status, `${path} ${JSON.stringify(res.body)}`).toBe(200);
      expect(res.body.page).toMatchObject({ hasMore: false });
    }
    const advances = await http().get(`/v1/batches/${seeded.batchId}/advance-requests`).set(asOwner).expect(200);
    expect(advances.body.data).toEqual([]);
    // LIVE: nothing is locked yet, so no share can be released.
    const availability = await http().get(`/v1/batches/${seeded.batchId}/advance-availability`).set(asOwner);
    expect(availability.status, JSON.stringify(availability.body)).toBe(200);
    expect(advanceAvailabilitySchema.parse(availability.body.data)).toEqual({ advanceBps: 3000, shareAmountsMinor: [], availableMinor: 0 });
    expect((await http().get(`/v1/batches/${randomUUID()}/advance-availability`).set(asOwner)).status).toBe(404);
    // A LIVE batch has no manifest yet; a buyer is not a member.
    expect((await http().get(`/v1/batches/${seeded.batchId}/manifest`).set(asOwner)).status).toBe(404);
    expect([403, 404]).toContain((await http().get('/v1/payouts').set({ Authorization: await buyer.auth(), 'X-Organisation-Id': seeded.organisationId })).status);
  });

  it('gives Finance the refund queue and refund detail; refuses non-staff and illegal transitions', async () => {
    expect(preorderId).toBeDefined();
    const refund = await db.refund.findFirstOrThrow({ where: { preorderId } });
    await db.refund.update({ where: { id: refund.id }, data: { status: 'PROCESSING' } });
    await db.refund.update({ where: { id: refund.id }, data: { status: 'FAILED', attempts: 3, lastError: 'BAD_REQUEST_ERROR: bank down' } });
    await db.refund.update({ where: { id: refund.id }, data: { status: 'MANUAL_REQUIRED' } });

    expect((await http().get('/v1/admin/queues/refund-failures').set('Authorization', await buyer.auth())).status).toBe(403);
    const queue = await http().get('/v1/admin/queues/refund-failures').query({ limit: 100 }).set('Authorization', await finance.auth());
    expect(queue.status, JSON.stringify(queue.body)).toBe(200);
    const items = queue.body.data.map((item: unknown) => adminQueueItemSchema.parse(item));
    expect(items.map((i: { subjectId: string }) => i.subjectId)).toContain(refund.id);

    const detail = await http().get(`/v1/admin/refunds/${refund.id}`).set('Authorization', await finance.auth()).expect(200);
    expect(refundSchema.parse(detail.body.data)).toMatchObject({ id: refund.id, status: 'MANUAL_REQUIRED' });

    // Retry needs a fresh TOTP; a manual-queue refund cannot be retried (409), only completed by hand.
    const stale = await http().post(`/v1/admin/refunds/${refund.id}/retry`).set('Authorization', await finance.auth({ totpSecondsAgo: 3_600 })).set('Idempotency-Key', `r-${tag()}`).send({});
    expect([401, 403]).toContain(stale.status);
    const retry = await http().post(`/v1/admin/refunds/${refund.id}/retry`).set('Authorization', await finance.auth()).set('Idempotency-Key', `r-${tag()}`).send({});
    expect(retry.status, JSON.stringify(retry.body)).toBe(409);

    const manual = {
      destination: { method: 'UPI', vpa: 'asha@okhdfcbank' },
      amountMinor: 49_000,
      bankReference: 'UTR998877',
      paidAt: new Date().toISOString(),
      reason: 'Provider refund failed three times',
    };
    const recorded = await http().post(`/v1/admin/refunds/${refund.id}/manual-complete`).set('Authorization', await finance.auth()).set('Idempotency-Key', `m-${tag()}`).send(manual);
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(200);
    expect(refundSchema.parse(recorded.body.data).status).toBe('MANUAL_REQUIRED');
    // The same Finance member cannot also approve it.
    const self = await http().post(`/v1/admin/refunds/${refund.id}/manual-approve`).set('Authorization', await finance.auth()).set('Idempotency-Key', `a-${tag()}`).send({});
    expect(self.status).toBe(403);
    expect(self.body.error.code).toBe('MAKER_CHECKER_VIOLATION');
    const checker = await user({ label: 'checker', email: `checker.${tag()}@${STAFF_DOMAIN}`, staffRole: 'FINANCE' });
    const approved = await http().post(`/v1/admin/refunds/${refund.id}/manual-approve`).set('Authorization', await checker.auth()).set('Idempotency-Key', `a-${tag()}`).send({});
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(refundSchema.parse(approved.body.data).status).toBe('PROCESSED_MANUALLY');
    const done = await http().get(`/v1/me/preorders/${preorderId}`).set('Authorization', await buyer.auth()).expect(200);
    expect(done.body.data.status).toBe('REFUNDED');
  });

  // ------------------------------------------------------------------ funded batch → delivery, delays

  type Seeded = Awaited<ReturnType<typeof seedBatch>>;
  let moderator: TestUser | null = null;
  const staffModerator = async () => (moderator ??= await user({ label: 'moderator', email: `moderator.${tag()}@${STAFF_DOMAIN}`, staffRole: 'MODERATOR' }));
  const asOwnerOf = async (batch: Seeded) => ({ Authorization: await owner.auth(), 'X-Organisation-Id': batch.organisationId });

  /** A buyer reserves, pays through the dev mock and confirms through the callback (real routes). */
  async function buyerPays(batch: Seeded, label: string): Promise<{ buyer: TestUser; preorderId: string }> {
    const b = await user({ label });
    const addr = await http().post('/v1/me/addresses').set('Authorization', await b.auth()).send(address(b)).expect(201);
    const current = await db.batch.findUniqueOrThrow({ where: { id: batch.batchId }, select: { currentTermsVersionId: true } });
    const created = await http()
      .post('/v1/checkout/preorders')
      .set('Authorization', await b.auth())
      .set('Idempotency-Key', `co-${tag()}`)
      .send({ batchId: batch.batchId, termsVersionId: current.currentTermsVersionId, items: [{ tierId: batch.tierId, quantity: 1 }], addressId: addr.body.data.id, confirmTotalMinor: 49_000 });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const paid = await http().post(`/v1/dev/mock-payments/${created.body.data.payment.providerOrderId}/complete`).set('Authorization', await b.auth()).send({ outcome: 'success' }).expect(200);
    const callback = await http()
      .post(`/v1/checkout/preorders/${created.body.data.preorder.id}/payment-callback`)
      .set('Authorization', await b.auth())
      .send({ provider: 'fake', ...paid.body.data })
      .expect(200);
    expect(callback.body.data.confirmed).toBe(true);
    return { buyer: b, preorderId: created.body.data.preorder.id as string };
  }

  /** The worker's close at the cutoff: two buyers trigger a concentration review that a moderator dismisses through the admin API. */
  async function fund(batch: Seeded): Promise<void> {
    await db.batch.update({ where: { id: batch.batchId }, data: { scheduledCloseAt: new Date(Date.now() - 60 * 60_000) } });
    let outcome = await evaluateBatchClose(money, batch.batchId);
    if (outcome === 'NEEDS_REVIEW') {
      const mod = await staffModerator();
      const queue = await http().get('/v1/admin/queues/risk').query({ limit: 100 }).set('Authorization', await mod.auth());
      expect(queue.status, JSON.stringify(queue.body)).toBe(200);
      const signals = await http().get('/v1/admin/risk-signals').query({ batchId: batch.batchId, open: 'true' }).set('Authorization', await mod.auth());
      expect(signals.status, JSON.stringify(signals.body)).toBe(200);
      expect(signals.body.data.length).toBeGreaterThan(0);
      for (const signal of signals.body.data as Array<{ id: string }>) {
        const resolved = await http().post(`/v1/admin/risk-signals/${signal.id}/resolve`).set('Authorization', await mod.auth()).send({ resolution: 'DISMISSED', note: 'Two known buyers' });
        expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
      }
      outcome = await evaluateBatchClose(money, batch.batchId);
    }
    expect(outcome).toBe('FUNDED');
  }

  async function startProduction(batch: Seeded, key = `ps-${tag()}`) {
    return http().post(`/v1/batches/${batch.batchId}/production-started`).set(await asOwnerOf(batch)).set('Idempotency-Key', key).send({ note: 'Raw material arrived' });
  }

  it('takes a funded batch through production start, manifest lock, AWB upload and delivery', async () => {
    const flow = await seedBatch(owner);
    const a = await buyerPays(flow, 'flow-a');
    const b = await buyerPays(flow, 'flow-b');
    await fund(flow);
    const asOwner = await asOwnerOf(flow);

    // The manifest can be built at FUNDED but only locked from IN_PRODUCTION.
    expect((await http().post(`/v1/batches/${flow.batchId}/production-started`).set(asOwner).send({})).status).toBe(400);
    const other = await seedBatch(owner);
    const foreign = await http()
      .post(`/v1/batches/${flow.batchId}/production-started`)
      .set(await asOwnerOf(other))
      .set('Idempotency-Key', `ps-${tag()}`)
      .send({});
    expect(foreign.status).toBe(404);
    const key = `ps-${tag()}`;
    const started = await startProduction(flow, key);
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    expect(batchSchema.parse(started.body.data).status).toBe('IN_PRODUCTION');
    const replay = await startProduction(flow, key);
    expect(replay.status).toBe(200);
    expect(replay.body.data.status).toBe('IN_PRODUCTION');
    expect((await startProduction(flow)).status).toBe(409);
    expect(await db.auditLog.findFirst({ where: { resourceId: flow.batchId, action: 'batch.production_started' } })).toMatchObject({ metadata: { note: 'Raw material arrived' } });

    const built = await http().post(`/v1/batches/${flow.batchId}/manifest`).set(asOwner).send({});
    expect(built.status, JSON.stringify(built.body)).toBe(200);
    const manifest = dispatchManifestSchema.parse(built.body.data);
    expect(manifest.status).toBe('DRAFT');
    await http().post(`/v1/manifests/${manifest.id}/lock`).set(asOwner).send({ confirm: true }).expect(400);
    const locked = await http().post(`/v1/manifests/${manifest.id}/lock`).set(asOwner).set('Idempotency-Key', `lock-${tag()}`).send({ confirm: true });
    expect(locked.status, JSON.stringify(locked.body)).toBe(200);
    expect(dispatchManifestSchema.parse(locked.body.data).status).toBe('LOCKED');
    const listed = await http().get(`/v1/manifests/${manifest.id}/shipments`).set(asOwner).expect(200);
    expect(listed.body.data).toHaveLength(2);

    const preorders = await db.preorder.findMany({ where: { id: { in: [a.preorderId, b.preorderId] } }, orderBy: { number: 'asc' } });
    const rows = preorders.map((p, i) => ({ preorderNumber: p.number, carrier: 'Delhivery', awb: `AWB${tag()}${i}`.toUpperCase(), handedOverAt: new Date().toISOString() }));
    const bulk = await http().post(`/v1/manifests/${manifest.id}/shipments:bulk`).set(asOwner).send({ rows });
    expect(bulk.status, JSON.stringify(bulk.body)).toBe(200);
    expect(bulkShipmentsResultSchema.parse(bulk.body.data)).toEqual({ accepted: 2, rejected: [] });
    expect((await db.batch.findUniqueOrThrow({ where: { id: flow.batchId } })).status).toBe('DISPATCHED');

    const shipments = await http().get(`/v1/manifests/${manifest.id}/shipments`).set(asOwner).expect(200);
    for (const shipment of shipments.body.data as Array<{ id: string }>) {
      const delivered = await http().patch(`/v1/shipments/${shipment.id}`).set(asOwner).send({ status: 'DELIVERED', deliveredAt: new Date().toISOString() });
      expect(delivered.status, JSON.stringify(delivered.body)).toBe(200);
      expect(shipmentSchema.parse(delivered.body.data).status).toBe('DELIVERED');
    }
    const mine = await http().get(`/v1/me/preorders/${a.preorderId}`).set('Authorization', await a.buyer.auth()).expect(200);
    expect(mine.body.data.status).toBe('DELIVERED');
    const confirmed = await http().post(`/v1/me/preorders/${a.preorderId}/confirm-delivery`).set('Authorization', await a.buyer.auth()).send({ receivedInGoodCondition: true });
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    expect((await http().post(`/v1/me/preorders/${a.preorderId}/confirm-delivery`).set('Authorization', await a.buyer.auth()).send({ receivedInGoodCondition: true })).status).toBe(200);
    expect(await db.auditLog.count({ where: { resourceId: a.preorderId, action: 'preorder.delivery_confirmed' } })).toBe(1);
    // Tranche B was scheduled at dispatch (awaiting Finance approval).
    const payouts = await http().get('/v1/payouts').query({ batchId: flow.batchId }).set(asOwner).expect(200);
    expect(payouts.body.data.map((p: { type: string }) => p.type)).toContain('DISPATCH_RELEASE');
  });

  it('lets Finance open only the files attached to a payout (the supplier PO), audited', async () => {
    const d = await seedBatch(owner);
    await buyerPays(d, 'po-a');
    await buyerPays(d, 'po-b');
    await fund(d);
    const file = () =>
      db.asset.create({
        data: { organisationId: d.organisationId, uploadedById: owner.id, purpose: 'KYB_DOC', bucket: 'test', storageKey: `test/${randomUUID()}`, mimeType: 'application/pdf', sizeBytes: 100n, sha256: sha256(randomUUID()), scanStatus: 'CLEAN', uploadCompletedAt: new Date() },
      });
    const po = await file();
    const kyb = await file();
    const payoutId = await requestAdvance(money, { userId: owner.id, type: 'USER', requestId: `req-${tag()}` }, d.organisationId, d.batchId, {
      supplierName: 'Millet Mills',
      supplierGstin: '29ABCDE1234F1Z5',
      poAmountMinor: 100_000n,
      requestedAmountMinor: 29_400n,
      poAssetIds: [po.id],
      expectedSupplyDate: new Date(Date.now() + 5 * DAY),
    });
    const asFinance = { Authorization: await finance.auth() };
    const opened = await http().get(`/v1/admin/payouts/${payoutId}/files/${po.id}/url`).set(asFinance);
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    expect(opened.body.data.url).toMatch(/^https?:\/\//);
    expect(await db.auditLog.findFirst({ where: { action: 'admin.asset.url_minted', resourceId: po.id }, select: { metadata: true } })).toMatchObject({ metadata: { payoutId } });
    // A file not on the payout, or the general file route: Finance never opens other seller files.
    expect((await http().get(`/v1/admin/payouts/${payoutId}/files/${kyb.id}/url`).set(asFinance)).status).toBe(404);
    expect((await http().get(`/v1/admin/assets/${kyb.id}/url`).set(asFinance)).status).toBe(403);
    expect([401, 403]).toContain((await http().get(`/v1/admin/payouts/${payoutId}/files/${po.id}/url`).set('Authorization', await owner.auth())).status);
  });

  it('applies dispatch delays proposed through catalog amendments: opt-out refunds, defaults after the window, one pending delay at a time', async () => {
    const d = await seedBatch(owner);
    const a = await buyerPays(d, 'delay-a');
    const b = await buyerPays(d, 'delay-b');
    await fund(d);
    expect((await startProduction(d)).status).toBe(200);
    const asOwner = await asOwnerOf(d);
    const evidence = await db.asset.create({
      data: { organisationId: d.organisationId, uploadedById: owner.id, purpose: 'BATCH_UPDATE', bucket: 'test', storageKey: `test/${randomUUID()}`, mimeType: 'image/png', sizeBytes: 100n, sha256: sha256(randomUUID()), scanStatus: 'CLEAN', uploadCompletedAt: new Date() },
    });
    const terms = await db.batchTermsVersion.findUniqueOrThrow({ where: { id: d.termsVersionId } });
    const propose = async (days: number) =>
      http()
        .post(`/v1/batches/${d.batchId}/amendments`)
        .set(asOwner)
        .set('Idempotency-Key', `am-${tag()}`)
        .send({ type: 'DISPATCH_DELAY', newEstDispatchBy: new Date(terms.estDispatchBy.getTime() + days * DAY).toISOString(), reason: 'Supplier shipment held at the port', evidenceAssetIds: [evidence.id] });

    const first = await propose(10);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const firstId = first.body.data.id as string;
    expect(await db.outboxEvent.count({ where: { eventType: 'preorder.amendment_response_due', aggregateId: { in: [a.preorderId, b.preorderId] } } })).toBe(2);
    const view = await http().get(`/v1/me/preorders/${b.preorderId}`).set('Authorization', await b.buyer.auth()).expect(200);
    expect(view.body.data.pendingAmendment).toMatchObject({ amendmentId: firstId, type: 'DISPATCH_DELAY', defaultOutcome: 'CONTINUE' });
    // The public terms moved with the delay.
    expect((await db.batch.findUniqueOrThrow({ where: { id: d.batchId }, include: { currentTerms: true } })).currentTerms?.estDispatchBy.getTime()).toBe(terms.estDispatchBy.getTime() + 10 * DAY);

    const pending = await propose(15);
    expect(pending.status).toBe(409);
    expect(JSON.stringify(pending.body)).toContain('DELAY_RESPONSE_PENDING');

    // Buyer A opts out: full refund; answering twice is refused.
    const optOut = await http().post(`/v1/me/preorders/${a.preorderId}/amendment-response`).set('Authorization', await a.buyer.auth()).send({ amendmentId: firstId, outcome: 'REFUND' });
    expect(optOut.status, JSON.stringify(optOut.body)).toBe(200);
    expect(optOut.body.data.status).toBe('REFUNDING');
    expect(await db.refund.findFirst({ where: { preorderId: a.preorderId } })).toMatchObject({ reason: 'DELAY_OPT_OUT', amountMinor: 49_000n });
    expect((await http().post(`/v1/me/preorders/${a.preorderId}/amendment-response`).set('Authorization', await a.buyer.auth()).send({ amendmentId: firstId, outcome: 'CONTINUE' })).status).toBe(409);

    // Fake clock: the 7-day window closes; buyer B said nothing → the first short delay defaults to CONTINUE.
    const later: MoneyContext = { ...money, now: () => new Date(Date.now() + 8 * DAY) };
    expect(await applyAmendmentDefaults(later)).toBeGreaterThanOrEqual(1);
    expect(await db.batchAmendmentResponse.findFirst({ where: { amendmentId: firstId, preorderId: b.preorderId } })).toMatchObject({ outcome: 'CONTINUE', isDefault: true });
    expect((await db.batchAmendment.findUniqueOrThrow({ where: { id: firstId } })).appliedAt).not.toBeNull();
    expect((await db.preorder.findUniqueOrThrow({ where: { id: b.preorderId } })).status).toBe('LOCKED');

    // A second delay defaults to REFUND: silent buyers are refunded after its window.
    const second = await propose(20);
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    const secondId = second.body.data.id as string;
    expect((await db.batchAmendment.findUniqueOrThrow({ where: { id: secondId } })).defaultOutcome).toBe('REFUND');
    const muchLater: MoneyContext = { ...money, now: () => new Date(Date.now() + 16 * DAY) };
    await applyAmendmentDefaults(muchLater);
    expect(await db.batchAmendmentResponse.findFirst({ where: { amendmentId: secondId, preorderId: b.preorderId } })).toMatchObject({ outcome: 'REFUND', isDefault: true });
    expect(await db.refund.findFirst({ where: { preorderId: b.preorderId } })).toMatchObject({ reason: 'DELAY_OPT_OUT', amountMinor: 49_000n });
    expect((await db.preorder.findUniqueOrThrow({ where: { id: b.preorderId } })).status).toBe('REFUNDING');
  });
});
