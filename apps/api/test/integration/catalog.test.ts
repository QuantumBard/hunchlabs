import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';
import {
  batchDetailSchema,
  batchPreviewSchema,
  gstinCheckCharacter,
  moderationCaseDetailSchema,
  publicBatchSchema,
  publicBrandSchema,
  publicProductSchema,
  serviceabilitySchema,
  shareCodeResolutionSchema,
} from '@hunchlabs/contracts';
import { canonicalJson } from '@hunchlabs/domain';
import { PrismaClient } from '@hunchlabs/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type DevKeyPair, type DevTokenClaims, generateDevKeyPair, mintDevToken, writeDevKeys } from '../../scripts/dev-auth';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { loadApiEnv } from '../../src/config/api-config.module';
import { GROWTH_RATE_LIMITER, TURNSTILE_VERIFIER } from '../../src/modules/growth';
import { MemoryRateLimiter } from '../../src/modules/growth/public-form/rate-limiter';
import type { TurnstileVerifier } from '../../src/modules/growth/public-form/turnstile';
import { SellerAccessService } from '../../src/modules/sellers/services/seller-access.service';

const TERMS = DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService;
const PRIVACY = DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice;
const AGREEMENT_VERSION = '2026-12-01';
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082',
  'hex',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');

/** Accepts any token except `bad`; Turnstile is never called over the network in tests. */
const fakeTurnstile: TurnstileVerifier = { enabled: true, verify: async ({ token }) => token !== 'bad' };

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const withoutGstin = (json: string) => json.replace(/\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]/g, '<gstin>');
const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
const randomPan = () => `${letters(3)}P${letters(1)}${1000 + Math.floor(Math.random() * 8000)}${letters(1)}`;
const gstinFor = (pan: string, stateCode = '29') => {
  const first14 = `${stateCode}${pan}1Z`;
  return `${first14}${gstinCheckCharacter(first14)}`;
};

describe('catalog, batches, public storefront and moderation API (integration)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let keys: DevKeyPair;
  let keysDir: string;
  const limiter = new MemoryRateLimiter();

  const http = () => request(app.getHttpServer());
  const randomPhone = () => `+9198${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;
  const suffix = randomUUID().slice(0, 8);

  interface TestUser {
    id: string;
    email: string;
    phone: string;
    bearer: (claims?: Partial<DevTokenClaims>) => Promise<string>;
  }

  async function provisionedUser(options: { sellerAccess?: boolean; label?: string } = {}): Promise<TestUser> {
    const id = randomUUID();
    const phone = randomPhone();
    const email = `${options.label ?? 'user'}.${id.slice(0, 8)}@example.in`;
    await db.user.create({
      data: {
        id,
        authSubjectId: id,
        phoneE164: phone,
        phoneVerifiedAt: new Date(),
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
    const bearer = async (claims: Partial<DevTokenClaims> = {}) =>
      `Bearer ${await mintDevToken(keys.privateJwk, { sub: id, phone, email, ...claims })}`;
    return { id, email, phone, bearer };
  }

  // ---- shared state across the ordered scenarios ----
  let owner: TestUser;
  let staff: TestUser;
  let viewer: TestUser;
  let operations: TestUser;
  let homeCategoryId: string;
  let foodCategoryId: string;
  let orgId: string;
  let orgSlug: string;
  let pan: string;
  // Never ends in 0000/9999 (the mock penny drop's FAILED/ERROR markers).
  const accountNumber = `5${Math.floor(1_000_000 + Math.random() * 8_000_000)}4321`;
  let productId: string;
  let productSlug: string;
  let variantId: string;
  let batchId: string;
  let publicCode: string;
  let termsVersionId: string;
  let kybDocumentId: string;

  const asOwner = async (claims: Partial<DevTokenClaims> = {}) => ({
    Authorization: await owner.bearer(claims),
    'X-Organisation-Id': orgId,
  });
  const asStaff = async () => ({ Authorization: await staff.bearer({ aal: 'aal2' }) });

  async function upload(purpose: 'PRODUCT_MEDIA' | 'KYB_DOC', bytes: Buffer, mimeType: string): Promise<string> {
    const intent = await http()
      .post('/v1/uploads')
      .set(await asOwner())
      .send({ purpose, mimeType, sizeBytes: bytes.length, sha256: sha256(bytes), fileName: purpose === 'KYB_DOC' ? 'gst-certificate.pdf' : 'mug.png' });
    expect(intent.status, JSON.stringify(intent.body)).toBe(201);
    const url = new URL(intent.body.data.uploadUrl as string);
    const put = await http().put(`${url.pathname}${url.search}`).set('content-type', mimeType).send(bytes);
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const done = await http().post(`/v1/uploads/${intent.body.data.assetId}/complete`).set(await asOwner()).send({});
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    return intent.body.data.assetId as string;
  }

  async function decideOnly(queue: string, subjectId: string, decision = 'APPROVE', notes?: string) {
    const list = await http().get(`/v1/admin/queues/${queue}`).set(await asStaff());
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    const item = (list.body.data as Array<{ id: string; subjectId: string }>).find((entry) => entry.subjectId === subjectId);
    expect(item, `no ${queue} case for ${subjectId}`).toBeDefined();
    const detail = await http().get(`/v1/admin/moderation/cases/${item!.id}`).set(await asStaff());
    expect(detail.status, JSON.stringify(detail.body)).toBe(200);
    expect(() => moderationCaseDetailSchema.parse(detail.body.data)).not.toThrow();
    const decided = await http()
      .post(`/v1/admin/moderation/cases/${item!.id}/decision`)
      .set(await asStaff())
      .send({ decision, checklist: [{ code: 'DOCS_MATCH', result: 'PASS' }], ...(notes ? { sellerVisibleNotes: notes } : {}) });
    return { caseId: item!.id, response: decided, detail: detail.body.data };
  }

  beforeAll(async () => {
    keysDir = mkdtempSync(join(tmpdir(), 'hl-api-catalog-'));
    keys = await generateDevKeyPair('catalog-test-key');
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
      GIT_SHA: 'abc1234',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forEnv(env)] })
      .overrideProvider(TURNSTILE_VERIFIER)
      .useValue(fakeTurnstile)
      .overrideProvider(GROWTH_RATE_LIMITER)
      .useValue(limiter)
      .compile();
    app = moduleRef.createNestApplication({ logger: ['error'] });
    configureApp(app, env);
    await app.init();
    app.get(SellerAccessService).invalidate();
    db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL! });

    // Reference data this file needs (the test database has migrations only, no seed).
    const home = await db.category.upsert({
      where: { slug: 'home-decor' },
      update: { status: 'ACTIVE', preorderEnabled: true },
      create: { slug: 'home-decor', name: 'Home & decor', status: 'ACTIVE', preorderEnabled: true, fulfilmentClass: 'HOME_NONELECTRICAL', complianceSchemaId: 'home_nonelectrical@1' },
    });
    const food = await db.category.upsert({
      where: { slug: 'packaged-food' },
      update: { status: 'ACTIVE', preorderEnabled: true },
      create: {
        slug: 'packaged-food',
        name: 'Packaged food',
        status: 'ACTIVE',
        preorderEnabled: true,
        fulfilmentClass: 'AMBIENT_FOOD',
        complianceSchemaId: 'food_packaged@1',
        requiredLicenceTypes: ['FSSAI'],
      },
    });
    homeCategoryId = home.id;
    foodCategoryId = food.id;
    for (const [pincode, stateCode, district] of [
      ['560001', 'KA', 'Bengaluru Urban'],
      ['560034', 'KA', 'Bengaluru Urban'],
      ['400001', 'MH', 'Mumbai'],
      ['110001', 'DL', 'New Delhi'],
    ] as const) {
      await db.pincodeDirectory.upsert({ where: { pincode }, update: {}, create: { pincode, stateCode, district } });
    }
    const bookOwner = randomUUID();
    const book = await db.priceBook.upsert({
      where: { code_countryCode_currency_version: { code: 'PLATFORM_FEES_IN', countryCode: 'IN', currency: 'INR', version: 1 } },
      update: { status: 'ACTIVE' },
      create: { code: 'PLATFORM_FEES_IN', version: 1, status: 'ACTIVE', effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdById: bookOwner },
    });
    await db.priceBookItem.upsert({
      where: { priceBookId_itemCode: { priceBookId: book.id, itemCode: 'SUCCESS_FEE' } },
      update: { rateBps: 800, isActive: true },
      create: { priceBookId: book.id, itemCode: 'SUCCESS_FEE', name: 'Success fee', billingUnit: 'PERCENT_OF_DISPATCHED_GMV', rateBps: 800 },
    });

    owner = await provisionedUser({ sellerAccess: true, label: 'owner' });
    staff = await provisionedUser({ label: 'moderator' });
    await db.platformRoleAssignment.create({ data: { userId: staff.id, role: 'MODERATOR', grantedById: staff.id } });
    viewer = await provisionedUser({ label: 'viewer' });
    operations = await provisionedUser({ label: 'ops' });
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    rmSync(keysDir, { recursive: true, force: true });
  });

  // ---------------------------------------------------------------------------------------
  // M1: seller onboarding and KYB
  // ---------------------------------------------------------------------------------------

  it('gates organisation creation on seller access and verified contacts', async () => {
    const outsider = await provisionedUser({ label: 'outsider' });
    const denied = await http()
      .post('/v1/organisations')
      .set('Authorization', await outsider.bearer())
      .send({ displayName: 'No Access Co', slug: `no-access-${suffix}`, legalEntityType: 'SOLE_PROPRIETORSHIP', primaryCategoryId: homeCategoryId, stateCode: 'KA' });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('SELLER_ACCESS_REQUIRED');

    orgSlug = `clayworks-${suffix}`;
    const created = await http()
      .post('/v1/organisations')
      .set('Authorization', await owner.bearer())
      .send({ displayName: 'Clayworks Studio', slug: orgSlug, legalEntityType: 'SOLE_PROPRIETORSHIP', primaryCategoryId: homeCategoryId, stateCode: 'KA' });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    orgId = created.body.data.id;
    const membership = await db.membership.findFirstOrThrow({ where: { organisationId: orgId, userId: owner.id } });
    expect(membership.role).toBe('OWNER');
    const events = await db.outboxEvent.findMany({ where: { aggregateId: orgId, eventType: 'seller.organisation_created' } });
    expect(events).toHaveLength(1);

    const duplicate = await http()
      .post('/v1/organisations')
      .set('Authorization', await owner.bearer())
      .send({ displayName: 'Clayworks Again', slug: orgSlug, legalEntityType: 'SOLE_PROPRIETORSHIP', primaryCategoryId: homeCategoryId, stateCode: 'KA' });
    expect(duplicate.status).toBe(409);

    await db.membership.createMany({
      data: [
        { organisationId: orgId, userId: viewer.id, role: 'VIEWER', status: 'ACTIVE' },
        { organisationId: orgId, userId: operations.id, role: 'OPERATIONS', status: 'ACTIVE' },
      ],
    });
  });

  it('completes the seller profile, KYC checks, payout account (step-up) and agreements', async () => {
    pan = randomPan();
    const gstin = gstinFor(pan);
    const address = { line1: '12 MG Road', city: 'Bengaluru', stateCode: 'KA', pincode: '560001' };
    const patched = await http()
      .patch('/v1/seller-profile')
      .set(await asOwner())
      .send({
        legalName: 'Asha Kumar',
        legalEntityType: 'SOLE_PROPRIETORSHIP',
        pan,
        gstMode: 'REGULAR',
        gstin,
        gstStateCode: 'KA',
        registeredAddress: address,
        pickupAddress: address,
        returnAddress: address,
        contacts: {
          supportEmail: 'support@clayworks.example',
          supportPhoneE164: '+918012345678',
          grievanceName: 'Asha Kumar',
          grievanceDesignation: 'Grievance Officer',
          grievanceEmail: 'grievance@clayworks.example',
          grievancePhoneE164: '+918012345679',
        },
      });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect(patched.body.data.panLast4).toBe(pan.slice(-4));
    // A GSTIN embeds the PAN by design (and is a public disclosure); nothing else may echo it.
    expect(withoutGstin(JSON.stringify(patched.body))).not.toContain(pan);

    const panCheck = await http().post('/v1/seller-profile/checks/pan').set(await asOwner()).send({ pan, nameOnPan: 'Asha Kumar' });
    expect(panCheck.status, JSON.stringify(panCheck.body)).toBe(200);
    expect(panCheck.body.data.status).toBe('PASSED');
    const gstCheck = await http().post('/v1/seller-profile/checks/gstin').set(await asOwner()).send({ gstin });
    expect(gstCheck.status, JSON.stringify(gstCheck.body)).toBe(200);
    expect(gstCheck.body.data.status).toBe('PASSED');

    // ⬆ step-up is required for payout accounts.
    const payoutBody = { accountHolderName: 'Asha Kumar', accountNumber, ifsc: 'HDFC0001234' };
    const noStepUp = await http().post('/v1/payout-accounts').set(await asOwner()).set('Idempotency-Key', `payout-${suffix}`).send(payoutBody);
    expect(noStepUp.status).toBe(401);
    expect(noStepUp.body.error.code).toBe('STEP_UP_REQUIRED');
    const payout = await http().post('/v1/payout-accounts').set(await asOwner({ aal: 'aal2' })).set('Idempotency-Key', `payout-${suffix}`).send(payoutBody);
    expect(payout.status, JSON.stringify(payout.body)).toBe(201);
    expect(payout.body.data.status).toBe('VERIFIED');
    expect(JSON.stringify(payout.body)).not.toContain(accountNumber);
    const replay = await http().post('/v1/payout-accounts').set(await asOwner({ aal: 'aal2' })).set('Idempotency-Key', `payout-${suffix}`).send(payoutBody);
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(await db.payoutAccount.count({ where: { organisationId: orgId } })).toBe(1);

    for (const code of ['SELLER_AGREEMENT', 'SELLER_UNDERTAKING_RULE_6', 'PA_LINKED_ACCOUNT_TERMS']) {
      const accepted = await http().post(`/v1/agreements/${code}/accept`).set(await asOwner()).send({ documentVersion: AGREEMENT_VERSION, accepted: true });
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(201);
    }

    const kybAsset = await upload('KYB_DOC', PDF, 'application/pdf');
    const attached = await http().post('/v1/seller-profile/documents').set(await asOwner()).send({ docType: 'GST_CERTIFICATE', assetId: kybAsset });
    expect(attached.status, JSON.stringify(attached.body)).toBe(201);
    kybDocumentId = attached.body.data.id;
  });

  it('enforces seller roles: VIEWER cannot write, OPERATIONS cannot open KYB documents', async () => {
    const viewerHeaders = { Authorization: await viewer.bearer(), 'X-Organisation-Id': orgId };
    const viewerRead = await http().get('/v1/seller-profile').set(viewerHeaders);
    expect(viewerRead.status).toBe(200);
    const viewerWrite = await http().patch('/v1/seller-profile').set(viewerHeaders).send({ tradeName: 'Nope' });
    expect(viewerWrite.status).toBe(403);
    expect(viewerWrite.body.error.code).toBe('PERMISSION_DENIED');
    const viewerProduct = await http().post('/v1/products').set(viewerHeaders).send({});
    expect(viewerProduct.status).toBe(403);

    // aal2 so the step-up guard passes and the role check is what refuses.
    const opsHeaders = { Authorization: await operations.bearer({ aal: 'aal2' }), 'X-Organisation-Id': orgId };
    const opsUrl = await http().get(`/v1/seller-profile/documents/${kybDocumentId}/url`).set(opsHeaders);
    expect(opsUrl.status).toBe(403);
    const opsPayout = await http().post('/v1/payout-accounts').set(opsHeaders).set('Idempotency-Key', 'ops-1').send({});
    expect(opsPayout.status).toBe(403);

    const ownerUrl = await http().get(`/v1/seller-profile/documents/${kybDocumentId}/url`).set(await asOwner());
    expect(ownerUrl.status, JSON.stringify(ownerUrl.body)).toBe(200);
    expect(ownerUrl.body.data.url).toContain('sig=');

    const stranger = await provisionedUser({ label: 'stranger' });
    const notMember = await http().get('/v1/seller-profile').set({ Authorization: await stranger.bearer(), 'X-Organisation-Id': orgId });
    expect(notMember.status).toBe(404);
  });

  it('submits KYB and verifies the seller through the admin queue', async () => {
    const submitted = await http().post('/v1/seller-profile/submit').set(await asOwner()).send({ confirmAccuracy: true });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);

    const nonStaff = await http().get('/v1/admin/queues/seller-kyb').set({ Authorization: await owner.bearer({ aal: 'aal2' }) });
    expect(nonStaff.status).toBe(403);

    const { response, detail } = await decideOnly('seller-kyb', orgId);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.data.status).toBe('RESOLVED');
    expect(withoutGstin(JSON.stringify(detail))).not.toContain(pan);
    expect(JSON.stringify(detail)).not.toContain(accountNumber);
    const profile = await db.sellerProfile.findUniqueOrThrow({ where: { organisationId: orgId } });
    expect(profile.verificationStatus).toBe('VERIFIED');
    expect(await db.outboxEvent.count({ where: { aggregateId: orgId, eventType: 'seller.verified' } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: 'admin.moderation.decided', organisationId: orgId } })).toBe(1);
  });

  // ---------------------------------------------------------------------------------------
  // M2: catalogue and listing moderation
  // ---------------------------------------------------------------------------------------

  it('blocks incomplete food listings at submit (FSSAI and label media)', async () => {
    const draft = await http()
      .post('/v1/products')
      .set(await asOwner())
      .send({
        categoryId: foodCategoryId,
        title: 'Ragi chips',
        slug: `ragi-chips-${suffix}`,
        brandName: 'Clayworks Pantry',
        shortDescription: 'Crunchy millet chips, small batch.',
        hsnCode: '2106',
        gstRateBps: 1200,
      });
    expect(draft.status, JSON.stringify(draft.body)).toBe(201);
    const submit = await http().post(`/v1/products/${draft.body.data.id}/submit`).set(await asOwner()).send({ confirmAccuracy: true });
    expect(submit.status).toBe(422);
    const codes = (submit.body.error.details.issues as Array<{ code: string }>).map((entry) => entry.code);
    expect(codes).toEqual(expect.arrayContaining(['MEDIA_REQUIRED', 'LICENCE_REQUIRED', 'VARIANT_REQUIRED']));
  });

  it('lists a product, uploads media and approves it through moderation', async () => {
    productSlug = `stoneware-mug-${suffix}`;
    const created = await http()
      .post('/v1/products')
      .set(await asOwner())
      .send({
        categoryId: homeCategoryId,
        title: 'Stoneware mug',
        slug: productSlug,
        brandName: 'Clayworks',
        shortDescription: 'Hand-thrown stoneware mug, 350 ml.',
        description: 'Wheel-thrown in Bengaluru and glazed in small batches. Microwave safe.',
        hsnCode: '6912',
        gstRateBps: 1200,
        manufacturerName: 'Clayworks Studio',
        manufacturerAddress: '12 MG Road, Bengaluru 560001',
        complianceAttributes: {
          manufacturerName: 'Clayworks Studio',
          manufacturerAddress: '12 MG Road, Bengaluru 560001',
          consumerCareEmail: 'care@clayworks.example',
          consumerCarePhoneE164: '+918012345670',
          countryOfOrigin: 'IN',
          material: 'Stoneware',
          returnPolicyCode: 'HOME_DAMAGE_48H',
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    productId = created.body.data.id;

    const variant = await http()
      .post(`/v1/products/${productId}/variants`)
      .set(await asOwner())
      .send({ sku: `MUG-${suffix}`, name: 'Speckled white', netQuantityValue: 1, netQuantityUnit: 'N', mrpMinor: 150_000, shippingWeightGrams: 600, lengthMm: 120, widthMm: 90, heightMm: 100 });
    expect(variant.status, JSON.stringify(variant.body)).toBe(201);
    variantId = variant.body.data.id;

    const assetId = await upload('PRODUCT_MEDIA', PNG, 'image/png');
    const media = await http().post(`/v1/products/${productId}/media`).set(await asOwner()).send({ assetId, role: 'PRIMARY', altText: 'Speckled stoneware mug' });
    expect(media.status, JSON.stringify(media.body)).toBe(201);

    const submitted = await http().post(`/v1/products/${productId}/submit`).set(await asOwner()).send({ confirmAccuracy: true });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    expect(submitted.body.data.status).toBe('IN_REVIEW');

    const { response } = await decideOnly('products', productId);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const product = await db.product.findUniqueOrThrow({ where: { id: productId } });
    expect(product.status).toBe('APPROVED');
    const approvedMedia = await db.productMedia.findFirstOrThrow({ where: { productId } });
    expect(approvedMedia.moderationStatus).toBe('APPROVED');
  });

  // ---------------------------------------------------------------------------------------
  // M3: batches, terms and publish
  // ---------------------------------------------------------------------------------------

  it('drafts a batch, previews net proceeds and submits it', async () => {
    const created = await http().post(`/v1/products/${productId}/batches`).set(await asOwner()).send({});
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const batch = batchDetailSchema.parse(created.body.data);
    batchId = batch.id;
    publicCode = batch.publicCode;
    expect(batch.status).toBe('DRAFT');
    expect(batch.draftTerms?.label).toBe('v1.0');

    const viewerWrite = await http()
      .put(`/v1/batches/${batchId}/tiers`)
      .set({ Authorization: await viewer.bearer(), 'X-Organisation-Id': orgId })
      .send({ tiers: [{ code: 'ONE', label: 'One mug', variantId, unitsPerItem: 1, priceMinor: 120_000, maxQtyPerBuyer: 5 }] });
    expect(viewerWrite.status).toBe(403);

    const tiers = await http()
      .put(`/v1/batches/${batchId}/tiers`)
      .set(await asOwner())
      .send({
        tiers: [
          { code: 'ONE', label: 'One mug', variantId, unitsPerItem: 1, priceMinor: 120_000, maxQtyPerBuyer: 5 },
          { code: 'PAIR', label: 'Pair of mugs', variantId, unitsPerItem: 2, priceMinor: 225_000, maxQtyPerBuyer: 3 },
        ],
      });
    expect(tiers.status, JSON.stringify(tiers.body)).toBe(200);
    const zones = await http()
      .put(`/v1/batches/${batchId}/zones`)
      .set(await asOwner())
      .send({
        zones: [
          { code: 'KA', label: 'Karnataka', rule: { states: ['KA'] }, deliveryFeeMinor: 4_900, estDeliveryDaysMin: 2, estDeliveryDaysMax: 4 },
          { code: 'MUMBAI', label: 'Mumbai', rule: { pincodePrefixes: ['400'] }, deliveryFeeMinor: 9_900, estDeliveryDaysMax: 6 },
        ],
      });
    expect(zones.status, JSON.stringify(zones.body)).toBe(200);

    // Open immediately so publish goes straight to LIVE.
    const opensAt = new Date(Date.now() - 60_000).toISOString();
    const terms = await http().patch(`/v1/batches/${batchId}/terms`).set(await asOwner()).send({ opensAt, faq: [{ q: 'Is it dishwasher safe?', a: 'Yes.' }] });
    expect(terms.status, JSON.stringify(terms.body)).toBe(200);

    const preview = await http().get(`/v1/batches/${batchId}/preview`).set(await asOwner());
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const parsed = batchPreviewSchema.parse(preview.body.data);
    expect(parsed.submitBlockers).toEqual([]);
    expect(parsed.netProceeds.lines.map((line) => line.code)).toEqual(['GROSS', 'COMMISSION', 'GST_ON_COMMISSION', 'TCS', 'TDS', 'NET']);
    expect(parsed.netProceeds.commissionBps).toBe(800);
    expect(parsed.netProceeds.netMinor).toBeLessThan(parsed.netProceeds.atCapitalMinor);
    termsVersionId = parsed.termsVersionId;

    const badSubmit = await http().post(`/v1/batches/${batchId}/submit`).set(await asOwner()).send({});
    expect(badSubmit.status).toBe(400);
    const submitted = await http().post(`/v1/batches/${batchId}/submit`).set(await asOwner()).send({ acknowledgeNetProceeds: true });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    expect(submitted.body.data.status).toBe('IN_REVIEW');
    const locked = await http().patch(`/v1/batches/${batchId}/terms`).set(await asOwner()).send({ moqUnits: 120 });
    expect(locked.status).toBe(409);
  });

  it('approves and publishes the batch, freezing the terms with a checksum', async () => {
    const { response } = await decideOnly('batch-terms', batchId);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect((await db.batch.findUniqueOrThrow({ where: { id: batchId } })).status).toBe('APPROVED');

    // MANAGER-level members cannot publish; publishing needs the linked payment account.
    const noKey = await http().post(`/v1/batches/${batchId}/publish`).set(await asOwner()).send({ termsVersionId });
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    const noLinked = await http().post(`/v1/batches/${batchId}/publish`).set(await asOwner()).set('Idempotency-Key', `publish-a-${suffix}`).send({ termsVersionId });
    expect(noLinked.status).toBe(422);
    expect(noLinked.body.error.details.blockers).toContain('LINKED_ACCOUNT_NOT_ACTIVATED');

    const payout = await db.payoutAccount.findFirstOrThrow({ where: { organisationId: orgId } });
    await db.providerLinkedAccount.create({
      data: { organisationId: orgId, provider: 'mock', providerAccountId: `acc_${suffix}`, status: 'ACTIVATED', payoutAccountId: payout.id, activatedAt: new Date() },
    });
    const published = await http().post(`/v1/batches/${batchId}/publish`).set(await asOwner()).set('Idempotency-Key', `publish-b-${suffix}`).send({ termsVersionId });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const batch = batchDetailSchema.parse(published.body.data);
    expect(batch.status).toBe('LIVE');
    expect(batch.terms?.checksumSha256).toMatch(/^[a-f0-9]{64}$/);

    const version = await db.batchTermsVersion.findUniqueOrThrow({ where: { id: termsVersionId } });
    expect(version.status).toBe('PUBLISHED');
    // The checksum re-verifies from the stored jsonb snapshot.
    expect(sha256(Buffer.from(canonicalJson(version.snapshot), 'utf8'))).toBe(version.checksumSha256);
    const organisation = await db.organisation.findUniqueOrThrow({ where: { id: orgId } });
    expect(organisation.slugLockedAt).not.toBeNull();
    const events = (await db.outboxEvent.findMany({ where: { aggregateId: batchId } })).map((event) => event.eventType);
    expect(events).toEqual(expect.arrayContaining(['batch.submitted', 'batch.approved', 'batch.published', 'batch.opened']));
  });

  it('keeps published terms immutable at the database (I-8 trigger)', async () => {
    await expect(db.batchTermsVersion.update({ where: { id: termsVersionId }, data: { moqUnits: 1 } })).rejects.toThrow(/HL001|immutable/);
    await expect(db.batchTermsVersion.delete({ where: { id: termsVersionId } })).rejects.toThrow(/HL001|cannot be deleted/);
    const tier = await db.batchTier.findFirstOrThrow({ where: { termsVersionId } });
    await expect(db.batchTier.update({ where: { id: tier.id }, data: { priceMinor: 1n } })).rejects.toThrow(/HL005/);
    const edit = await http().put(`/v1/batches/${batchId}/zones`).set(await asOwner()).send({ zones: [{ code: 'KA', label: 'Karnataka', rule: { states: ['KA'] }, deliveryFeeMinor: 0 }] });
    expect(edit.status).toBe(409);
  });

  it('serves public brand, product, batch and share-code pages without PII', async () => {
    // Food pilot: the verified, unexpired FSSAI licence is disclosed; pending and expired ones are not.
    const digits = (count: number) => Array.from({ length: count }, () => Math.floor(Math.random() * 10)).join('');
    const [fssaiNumber, pendingFssai, expiredFssai] = [`1${digits(13)}`, `2${digits(13)}`, `3${digits(13)}`];
    const day = 86_400_000;
    await db.complianceLicence.createMany({
      data: [
        { organisationId: orgId, licenceType: 'FSSAI', number: fssaiNumber, issuedTo: 'Asha Kumar', verificationStatus: 'VERIFIED', validUntil: new Date(Date.now() + 365 * day), updatedAt: new Date(Date.now() - day) },
        { organisationId: orgId, licenceType: 'FSSAI', number: pendingFssai, issuedTo: 'Asha Kumar', verificationStatus: 'PENDING' },
        { organisationId: orgId, licenceType: 'FSSAI', number: expiredFssai, issuedTo: 'Asha Kumar', verificationStatus: 'VERIFIED', validUntil: new Date(Date.now() - day) },
      ],
    });

    const byCode = await http().get(`/v1/public/b/${publicCode}`);
    expect(byCode.status, JSON.stringify(byCode.body)).toBe(200);
    const resolution = shareCodeResolutionSchema.parse(byCode.body.data);
    expect(resolution.canonicalPath).toBe(`/brands/${orgSlug}/${productSlug}`);
    const page = publicBatchSchema.parse(resolution.batch);
    expect(page.status).toBe('LIVE');
    expect(page.progress).toBeNull(); // below 10 % and fewer than 10 buyers
    expect(page.seller.verified).toBe(true);
    expect(page.tiers).toHaveLength(2);
    // Unit sale price is declared on the MRP (₹1,500 a mug), the same for both tiers and the product page.
    expect(page.tiers.map((tier) => tier.unitSalePriceLabel)).toEqual(['₹1,500.00 per unit', '₹1,500.00 per unit']);
    expect(page.zones.map((zone) => zone.coverageSummary)).toEqual(['Karnataka', 'PIN codes starting 400']);
    expect(page.termsChecksumSha256).toMatch(/^[a-f0-9]{64}$/);

    const brand = await http().get(`/v1/public/brands/${orgSlug}`);
    expect(brand.status, JSON.stringify(brand.body)).toBe(200);
    const brandDto = publicBrandSchema.parse(brand.body.data);
    expect(brandDto.activeBatches.map((card) => card.id)).toContain(batchId);
    const product = await http().get(`/v1/public/brands/${orgSlug}/products/${productSlug}`);
    expect(product.status, JSON.stringify(product.body)).toBe(200);
    const productDto = publicProductSchema.parse(product.body.data);
    expect(productDto.activeBatch?.id).toBe(batchId);
    expect(productDto.media[0]?.url).toContain('/v1/dev-storage/');
    const list = await http().get('/v1/public/batches?status=live&category=home-decor');
    expect(list.status).toBe(200);
    expect((list.body.data as Array<{ id: string }>).map((card) => card.id)).toContain(batchId);

    // Seller disclosures (CP E-Com Rules 5(3)) are exactly these keys, checked on the raw JSON
    // because zod parsing would strip extras. The grievance officer's published line and the FSSAI
    // licence are intended; the owner's own contacts are not.
    const disclosure = {
      organisationSlug: orgSlug,
      displayName: 'Clayworks Studio',
      legalName: 'Asha Kumar',
      gstin: expect.stringMatching(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/),
      registeredAddress: expect.stringContaining('12 MG Road'),
      supportEmail: 'support@clayworks.example',
      supportPhoneE164: '+918012345678',
      grievanceOfficerName: 'Asha Kumar',
      grievanceEmail: 'grievance@clayworks.example',
      grievanceOfficerDesignation: 'Grievance Officer',
      grievancePhoneE164: '+918012345679',
      fssaiLicenceNumber: fssaiNumber,
      verified: true,
      tier: expect.any(String),
    };
    expect(byCode.body.data.batch.seller).toStrictEqual(disclosure);
    expect(brand.body.data.disclosures).toStrictEqual(disclosure);
    expect(product.body.data.seller).toStrictEqual(disclosure);
    // Discovery cards carry no seller contacts at all.
    expect(JSON.stringify(list.body)).not.toMatch(/\+918012345679|grievance|fssai/i);

    const everything = withoutGstin(JSON.stringify([byCode.body, brand.body, product.body, list.body]));
    for (const secret of [pan, accountNumber, owner.email, owner.phone, viewer.email, pendingFssai, expiredFssai]) {
      expect(everything).not.toContain(secret);
    }
    expect(everything).not.toMatch(/panLast4|accountLast4|contactRef|consentRecordId|issuedTo|documentAssetId/);

    const missing = await http().get('/v1/public/b/ZZZZZZZZ');
    expect(missing.status).toBe(404);
  });

  it('answers serviceability by PIN code', async () => {
    const ka = await http().get(`/v1/public/batches/${batchId}/serviceability?pincode=560034`);
    expect(ka.status, JSON.stringify(ka.body)).toBe(200);
    const kaDto = serviceabilitySchema.parse(ka.body.data);
    expect(kaDto).toMatchObject({ serviceable: true, zoneCode: 'KA', deliveryFeeMinor: 4_900, reason: null });
    const mumbai = serviceabilitySchema.parse((await http().get(`/v1/public/batches/${batchId}/serviceability?pincode=400001`)).body.data);
    expect(mumbai.zoneCode).toBe('MUMBAI');
    const delhi = serviceabilitySchema.parse((await http().get(`/v1/public/batches/${batchId}/serviceability?pincode=110001`)).body.data);
    expect(delhi).toMatchObject({ serviceable: false, reason: 'NO_ZONE_MATCH' });
    // A real-looking PIN the loaded directory lacks is unknown here too, as it is when saving an address.
    const chennai = serviceabilitySchema.parse((await http().get(`/v1/public/batches/${batchId}/serviceability?pincode=600017`)).body.data);
    expect(chennai).toMatchObject({ serviceable: false, reason: 'UNKNOWN_PINCODE', deliveryFeeMinor: null });
    const invalid = await http().get(`/v1/public/batches/${batchId}/serviceability?pincode=12`);
    expect(invalid.status).toBe(400);
  });

  it('registers consent-gated interest, dedupes it and rate-limits per contact', async () => {
    const email = `fan.${suffix}@example.in`;
    const noConsent = await http().post(`/v1/public/batches/${batchId}/interest`).send({ channel: 'EMAIL', email });
    expect(noConsent.status).toBe(400);
    const first = await http().post(`/v1/public/batches/${batchId}/interest`).send({ channel: 'EMAIL', email, notifyConsent: true, turnstileToken: 'ok' });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.data).toEqual({ registered: true, batchId, productId });
    const again = await http().post(`/v1/public/batches/${batchId}/interest`).send({ channel: 'EMAIL', email, notifyConsent: true, turnstileToken: 'ok' });
    expect(again.status).toBe(200);
    const interests = await db.batchInterest.findMany({ where: { batchId, cancelledAt: null } });
    expect(interests).toHaveLength(1);
    expect(interests[0]?.contactRef).not.toContain(email);
    const consent = await db.consentRecord.findUniqueOrThrow({ where: { id: interests[0]!.consentRecordId } });
    expect(consent).toMatchObject({ subjectType: 'INTEREST', purpose: 'hunchlabs_marketing', channel: 'email', action: 'GRANTED' });
    expect(JSON.stringify(consent.evidence)).not.toContain(email);

    const captcha = await http().post(`/v1/public/products/${productId}/interest`).send({ channel: 'EMAIL', email: `other.${suffix}@example.in`, notifyConsent: true, turnstileToken: 'bad' });
    expect(captcha.status).toBe(403);
    expect(captcha.body.error.code).toBe('CAPTCHA_FAILED');

    const signedIn = await http().post(`/v1/public/products/${productId}/interest`).set('Authorization', await viewer.bearer()).send({ channel: 'EMAIL', notifyConsent: true });
    expect(signedIn.status, JSON.stringify(signedIn.body)).toBe(200);
    expect(signedIn.body.data).toEqual({ registered: true, batchId: null, productId });

    const withdrawn = await http().delete(`/v1/public/batches/${batchId}/interest`).send({ email, turnstileToken: 'ok' });
    expect(withdrawn.status).toBe(204);
    expect(await db.batchInterest.count({ where: { batchId, cancelledAt: null } })).toBe(0);

    // Per-contact limit (5 a day): the sixth attempt for the same contact is throttled.
    const spam = `spam.${suffix}@example.in`;
    let last = 200;
    for (let i = 0; i < 6; i += 1) {
      last = (await http().post(`/v1/public/batches/${batchId}/interest`).send({ channel: 'EMAIL', email: spam, notifyConsent: true, turnstileToken: 'ok' })).status;
    }
    expect(last).toBe(429);
    // Interest never moves funding progress.
    expect((await db.batch.findUniqueOrThrow({ where: { id: batchId } })).committedCapitalMinor).toBe(0n);
  });

  it('extends the cutoff once as a new terms version and refuses early close below the goal', async () => {
    const before = await db.batchTermsVersion.findUniqueOrThrow({ where: { id: termsVersionId } });
    const closeEarly = await http().post(`/v1/batches/${batchId}/close-early`).set(await asOwner()).set('Idempotency-Key', `close-${suffix}`).send({ confirm: true });
    expect(closeEarly.status).toBe(409);
    expect(closeEarly.body.error.details.reason).toBe('THRESHOLD_NOT_MET');

    const newCutoff = new Date(before.cutoffAt.getTime() + 7 * 86_400_000).toISOString();
    const extended = await http()
      .post(`/v1/batches/${batchId}/amendments`)
      .set(await asOwner())
      .set('Idempotency-Key', `extend-${suffix}`)
      .send({ type: 'CUTOFF_EXTENSION', newCutoffAt: newCutoff, reason: 'Two stockists asked for one more week.' });
    expect(extended.status, JSON.stringify(extended.body)).toBe(201);
    expect(extended.body.data.termsVersionId).not.toBe(termsVersionId);
    const old = await db.batchTermsVersion.findUniqueOrThrow({ where: { id: termsVersionId } });
    expect(old.status).toBe('SUPERSEDED');
    const current = await db.batchTermsVersion.findUniqueOrThrow({ where: { id: extended.body.data.termsVersionId } });
    expect(current).toMatchObject({ status: 'PUBLISHED', major: 2, minor: 0 });
    expect(current.cutoffAt.toISOString()).toBe(newCutoff);
    expect(current.estDispatchBy.getTime() - before.estDispatchBy.getTime()).toBe(7 * 86_400_000);
    expect(sha256(Buffer.from(canonicalJson(current.snapshot), 'utf8'))).toBe(current.checksumSha256);
    const extendedEvent = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: batchId, eventType: 'batch.cutoff_extended' } });
    expect(extendedEvent.payload).toMatchObject({ batchId, amendmentId: extended.body.data.id, newCutoffAt: newCutoff });

    const twice = await http()
      .post(`/v1/batches/${batchId}/amendments`)
      .set(await asOwner())
      .set('Idempotency-Key', `extend-2-${suffix}`)
      .send({ type: 'CUTOFF_EXTENSION', newCutoffAt: new Date(current.cutoffAt.getTime() + 86_400_000).toISOString(), reason: 'Trying to extend a second time.' });
    expect(twice.status).toBe(409);
  });

  it('pauses, resumes and cancels a batch only with OWNER step-up', async () => {
    const paused = await http().post(`/v1/batches/${batchId}/pause`).set(await asOwner()).send({ reason: 'Kiln repair' });
    expect(paused.status, JSON.stringify(paused.body)).toBe(200);
    expect(paused.body.data.status).toBe('PAUSED');
    const resumed = await http().post(`/v1/batches/${batchId}/resume`).set(await asOwner()).send({});
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.status).toBe('LIVE');

    const progress = await http().get(`/v1/batches/${batchId}/progress`).set({ Authorization: await viewer.bearer(), 'X-Organisation-Id': orgId });
    expect(progress.status, JSON.stringify(progress.body)).toBe(200);
    expect(progress.body.data).toMatchObject({ batchId, pctBps: 0, remainingUnits: 300 });

    const body = { reason: 'Clay supplier went out of business.', confirm: true };
    const viewerCancel = await http().post(`/v1/batches/${batchId}/cancel`).set({ Authorization: await viewer.bearer({ aal: 'aal2' }), 'X-Organisation-Id': orgId }).set('Idempotency-Key', `cancel-v-${suffix}`).send(body);
    expect(viewerCancel.status).toBe(403);
    const noStepUp = await http().post(`/v1/batches/${batchId}/cancel`).set(await asOwner()).set('Idempotency-Key', `cancel-${suffix}`).send(body);
    expect(noStepUp.status).toBe(401);
    expect(noStepUp.body.error.code).toBe('STEP_UP_REQUIRED');
    const cancelled = await http().post(`/v1/batches/${batchId}/cancel`).set(await asOwner({ aal: 'aal2' })).set('Idempotency-Key', `cancel-${suffix}`).send(body);
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    const event = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: batchId, eventType: 'batch.cancelled' } });
    expect(event.payload).toEqual({ batchId, committedCapitalMinor: 0, preorderCount: 0 });
  });

  it('lets staff hold and force-cancel batches with step-up, and audits it', async () => {
    const second = await http().post(`/v1/products/${productId}/batches`).set(await asOwner()).send({});
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    const secondId = second.body.data.id as string;
    expect(second.body.data.number).toBe(2);

    const hold = { hold: true, reason: 'Chargeback spike under review.' };
    const noStepUp = await http().post(`/v1/admin/batches/${secondId}/risk-hold`).set({ Authorization: await staff.bearer({ aal: 'aal2', totpSecondsAgo: 3_600 }) }).set('Idempotency-Key', `hold-${suffix}`).send(hold);
    expect(noStepUp.status).toBe(401);
    const held = await http().post(`/v1/admin/batches/${secondId}/risk-hold`).set(await asStaff()).set('Idempotency-Key', `hold-${suffix}`).send(hold);
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    expect(held.body.data.riskHold).toBe(true);

    const forced = await http()
      .post(`/v1/admin/batches/${secondId}/force-cancel`)
      .set(await asStaff())
      .set('Idempotency-Key', `force-${suffix}`)
      .send({ reason: 'Seller asked support to withdraw it.', confirm: true });
    expect(forced.status, JSON.stringify(forced.body)).toBe(200);
    expect(forced.body.data.status).toBe('CANCELLED');
    const audit = await db.auditLog.findFirstOrThrow({ where: { resourceId: secondId, action: 'admin.batch.force_cancelled' } });
    expect(audit.actorType).toBe('STAFF');
  });
});
