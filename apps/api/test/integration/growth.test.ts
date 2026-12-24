import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';
import { waitlistJoinResultSchema } from '@hunchlabs/contracts';
import { PrismaClient } from '@hunchlabs/database';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type DevKeyPair, type DevTokenClaims, generateDevKeyPair, mintDevToken, writeDevKeys } from '../../scripts/dev-auth';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { loadApiEnv } from '../../src/config/api-config.module';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';
import { decodeWaitlistCode } from '../../src/modules/growth/codes';
import { GROWTH_RATE_LIMITER, ReferralService, TURNSTILE_VERIFIER } from '../../src/modules/growth';
import { MemoryRateLimiter } from '../../src/modules/growth/public-form/rate-limiter';
import type { TurnstileVerifier } from '../../src/modules/growth/public-form/turnstile';

const TERMS = DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService;
const PRIVACY = DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice;
const DAY_MS = 86_400_000;

/** Accepts any token except `bad` (Turnstile is never called over the network in tests). */
const fakeTurnstile: TurnstileVerifier = { enabled: true, verify: async ({ token }) => token !== 'bad' };

describe('growth API (integration)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let keys: DevKeyPair;
  let keysDir: string;
  const limiter = new MemoryRateLimiter();

  const token = (claims: DevTokenClaims) => mintDevToken(keys.privateJwk, claims);
  const http = () => request(app.getHttpServer());
  const randomPhone = () => `+9197${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;
  const randomEmail = (label = 'maker') => `${label}.${randomUUID().slice(0, 8)}@example.in`;

  async function provisionedUser(options: { email?: string; phone?: string; createdAt?: Date } = {}) {
    const id = randomUUID();
    const phone = options.phone ?? randomPhone();
    await db.user.create({
      data: {
        id,
        authSubjectId: id,
        phoneE164: phone,
        phoneVerifiedAt: new Date(),
        emailNormalized: options.email ?? null,
        emailVerifiedAt: options.email ? new Date() : null,
        ageConfirmedAt: new Date(),
        status: 'ACTIVE',
        ...(options.createdAt ? { createdAt: options.createdAt } : {}),
        consentRecords: {
          create: [
            { subjectType: 'USER', subjectId: id, purpose: 'terms_of_service', action: 'GRANTED', noticeVersion: TERMS, surface: 'test' },
            { subjectType: 'USER', subjectId: id, purpose: 'privacy_notice', action: 'GRANTED', noticeVersion: PRIVACY, surface: 'test' },
          ],
        },
      },
    });
    const bearer = async (claims: Partial<DevTokenClaims> = {}) =>
      `Bearer ${await token({ sub: id, phone, ...(options.email ? { email: options.email } : {}), ...claims })}`;
    return { id, phone, email: options.email ?? null, bearer };
  }

  async function staffUser() {
    const staff = await provisionedUser();
    await db.platformRoleAssignment.create({ data: { userId: staff.id, role: 'MODERATOR', grantedById: staff.id } });
    return { ...staff, staffBearer: () => staff.bearer({ aal: 'aal2' }) };
  }

  const sellerBody = (overrides: Record<string, unknown> = {}) => ({
    role: 'SELLER',
    email: randomEmail(),
    name: 'Asha',
    brand: 'Millet Kitchen',
    categoryHint: 'packaged-food',
    city: 'Pune',
    audienceSizeBucket: '10k-50k',
    plannedMonth: monthFromNow(1),
    instagramHandle: '@millet.kitchen',
    noticeVersion: PRIVACY,
    turnstileToken: 'ok',
    ...overrides,
  });

  function monthFromNow(months: number): string {
    const date = new Date();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  const joinWaitlist = (body: Record<string, unknown>) => http().post('/v1/waitlist').send(body);
  const outboxFor = (aggregateId: string) => db.outboxEvent.findMany({ where: { aggregateId }, orderBy: { occurredAt: 'asc' } });

  beforeAll(async () => {
    keysDir = mkdtempSync(join(tmpdir(), 'hl-api-growth-'));
    keys = await generateDevKeyPair('growth-test-key');
    const { jwksFile } = writeDevKeys(keysDir, keys);
    const env = loadApiEnv({
      NODE_ENV: 'test',
      APP_ENV: 'ci',
      DATABASE_URL: process.env.DATABASE_URL,
      ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key',
      AUTH_DEV_JWKS_FILE: jwksFile,
      ALLOWED_ORIGINS: 'http://localhost:3000',
      APP_BASE_URL: 'https://hunchlabs.test',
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
    db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL! });

    // This file owns the growth tables in its test database: start from an empty waitlist so
    // positions and counts are deterministic.
    await db.referralAttribution.deleteMany({});
    await db.waitlistEntry.deleteMany({});
    await db.inviteCode.deleteMany({});
    await db.referralCode.deleteMany({});
    await db.consentRecord.deleteMany({ where: { subjectType: 'WAITLIST_ENTRY' } });
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    rmSync(keysDir, { recursive: true, force: true });
  });

  beforeEach(() => limiter.reset());

  describe('POST /v1/waitlist', () => {
    it('adds a seller with a score, an honest position, per-channel consent and outbox events', async () => {
      const email = randomEmail('first');
      const phone = randomPhone();
      const response = await joinWaitlist(sellerBody({ email, phone, consentChannels: { whatsapp: true } })).expect(200);
      const result = waitlistJoinResultSchema.parse(response.body.data);
      expect(result).toMatchObject({ role: 'SELLER', status: 'WAITING', position: 1, waitingCount: 1 });
      expect(result.referralCode).toMatch(/^W[0-9A-Z]{26}$/);
      expect(result.referralPath).toBe(`/waitlist?ref=${result.referralCode}`);

      const entryId = decodeWaitlistCode(result.referralCode!)!;
      const entry = await db.waitlistEntry.findUniqueOrThrow({ where: { id: entryId } });
      expect(entry).toMatchObject({ emailNormalized: email, phoneE164: phone, instagramHandle: 'millet.kitchen', status: 'WAITING', score: 5 * 5 * 5 + 2 });

      const consents = await db.consentRecord.findMany({ where: { subjectType: 'WAITLIST_ENTRY', subjectId: entryId } });
      expect(consents.map((row) => `${row.purpose}:${row.channel}:${row.action}`).sort()).toEqual([
        'hunchlabs_marketing:whatsapp:GRANTED',
        'privacy_notice:web:GRANTED',
      ]);
      expect(consents.every((row) => row.noticeVersion === PRIVACY && row.surface === 'waitlist' && row.userId === null)).toBe(true);
      const evidence = consents[0]!.evidence as Record<string, unknown>;
      expect(Object.keys(evidence).sort()).toEqual(['contactConfirmed', 'ipHash', 'locale', 'userAgentHash']);
      expect(JSON.stringify(evidence)).not.toContain('127.0.0.1');

      const events = await outboxFor(entryId);
      expect(events.map((event) => event.eventType)).toEqual(['waitlist.joined']);
      expect(events[0]!.payload).toEqual({ waitlistEntryId: entryId, role: 'SELLER' });
      const consentEvents = await db.outboxEvent.findMany({ where: { aggregateId: { in: consents.map((row) => row.id) } } });
      expect(consentEvents.map((event) => event.eventType)).toEqual(['consent.granted', 'consent.granted']);
    });

    it('answers a repeat sign-up with the same entry, never changing it, and only appends new opt-ins', async () => {
      const email = randomEmail('repeat');
      const first = waitlistJoinResultSchema.parse((await joinWaitlist(sellerBody({ email, brand: 'Original' })).expect(200)).body.data);
      const entryId = decodeWaitlistCode(first.referralCode!)!;

      const again = waitlistJoinResultSchema.parse(
        (await joinWaitlist(sellerBody({ email, brand: 'Changed by someone else', consentChannels: { email: true } })).expect(200)).body.data,
      );
      expect(again.referralCode).toBe(first.referralCode);
      expect((await db.waitlistEntry.findUniqueOrThrow({ where: { id: entryId } })).brand).toBe('Original');
      expect(await db.waitlistEntry.count({ where: { emailNormalized: email } })).toBe(1);

      await joinWaitlist(sellerBody({ email, consentChannels: { email: true } })).expect(200);
      const consents = await db.consentRecord.findMany({ where: { subjectType: 'WAITLIST_ENTRY', subjectId: entryId } });
      expect(consents.map((row) => `${row.purpose}:${row.channel}`).sort()).toEqual(['hunchlabs_marketing:email', 'privacy_notice:web']);
      expect((await outboxFor(entryId)).map((event) => event.eventType)).toEqual(['waitlist.joined']);
    });

    it('adds buyers for first-batch alerts without a rank or share code', async () => {
      const response = await joinWaitlist({
        role: 'BUYER',
        phone: randomPhone(),
        categoryHint: 'packaged-food,home-lifestyle',
        city: 'Bengaluru',
        marketingConsent: true,
        noticeVersion: PRIVACY,
        turnstileToken: 'ok',
        anonymousId: randomUUID(),
        attribution: { lastTouch: { refType: 'direct', landingPath: '/waitlist' }, selfReportedSource: 'friend' },
      }).expect(200);
      expect(response.body.data).toMatchObject({ role: 'BUYER', status: 'WAITING', position: null, waitingCount: null, referralCode: null });
      const buyer = await db.waitlistEntry.findFirstOrThrow({ where: { role: 'BUYER' }, orderBy: { createdAt: 'desc' } });
      expect(buyer).toMatchObject({ score: null, source: 'friend', brand: null, audienceSizeBucket: null });
      const consents = await db.consentRecord.findMany({ where: { subjectType: 'WAITLIST_ENTRY', subjectId: buyer.id } });
      expect(consents.map((row) => `${row.purpose}:${row.channel}`).sort()).toEqual(['hunchlabs_marketing:whatsapp', 'privacy_notice:web']);
    });

    it('moves a seller up when another maker joins with their share code', async () => {
      const low = { audienceSizeBucket: 'lt_1k', categoryHint: 'personal-care', instagramHandle: undefined, brand: undefined };
      const position = async (email: string) =>
        waitlistJoinResultSchema.parse((await joinWaitlist(sellerBody({ email })).expect(200)).body.data).position!;

      const peerEmail = randomEmail('peer');
      await joinWaitlist(sellerBody({ ...low, email: peerEmail, plannedMonth: monthFromNow(1) })).expect(200); // 1 × 5 × 1 = 5
      const referrerEmail = randomEmail('referrer');
      const referrer = waitlistJoinResultSchema.parse(
        (await joinWaitlist(sellerBody({ ...low, email: referrerEmail, plannedMonth: monthFromNow(12) })).expect(200)).body.data,
      );
      const referrerId = decodeWaitlistCode(referrer.referralCode!)!;
      expect((await db.waitlistEntry.findUniqueOrThrow({ where: { id: referrerId } })).score).toBe(1);
      expect(referrer.position).toBeGreaterThan(await position(peerEmail));

      await joinWaitlist(sellerBody({ ...low, categoryHint: 'other', referrerCode: referrer.referralCode })).expect(200);
      expect((await db.waitlistEntry.findUniqueOrThrow({ where: { id: referrerId } })).score).toBe(11);
      const [referrerNow, peerNow] = [await position(referrerEmail), await position(peerEmail)];
      expect(referrerNow).toBeLessThan(peerNow);
      expect(referrerNow).toBeLessThan(referrer.position!);
    });

    it('drops referrer codes that point at nothing', async () => {
      const result = waitlistJoinResultSchema.parse((await joinWaitlist(sellerBody({ referrerCode: 'W0000000000000000000000000Z' })).expect(200)).body.data);
      const entry = await db.waitlistEntry.findUniqueOrThrow({ where: { id: decodeWaitlistCode(result.referralCode!)! } });
      expect(entry.referrerCode).toBeNull();
    });

    it('rejects honeypot submissions, missing contacts and opt-ins without a contact', async () => {
      expect((await joinWaitlist(sellerBody({ website: 'spam.example' })).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
      expect((await joinWaitlist(sellerBody({ email: undefined })).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
      expect((await joinWaitlist(sellerBody({ consentChannels: { whatsapp: true } })).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects a failed Turnstile challenge with 403 CAPTCHA_FAILED', async () => {
      const email = randomEmail('bot');
      expect((await joinWaitlist(sellerBody({ email, turnstileToken: 'bad' })).expect(403)).body.error.code).toBe('CAPTCHA_FAILED');
      expect(await db.waitlistEntry.count({ where: { emailNormalized: email } })).toBe(0);
    });

    it('rate-limits per contact (3 a day) and per IP (10 per 10 minutes)', async () => {
      const email = randomEmail('limited');
      for (let i = 0; i < 3; i += 1) await joinWaitlist(sellerBody({ email })).expect(200);
      const limited = await joinWaitlist(sellerBody({ email })).expect(429);
      expect(limited.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { retryAfterSec: expect.any(Number) } });

      limiter.reset();
      for (let i = 0; i < 10; i += 1) await joinWaitlist(sellerBody()).expect(200);
      expect((await joinWaitlist(sellerBody()).expect(429)).body.error.code).toBe('RATE_LIMITED');
    });
  });

  describe('invite codes', () => {
    it('restricts growth admin routes to staff with admin.seller:manage at aal2', async () => {
      const buyer = await provisionedUser();
      expect((await http().get('/v1/admin/waitlist').set('Authorization', await buyer.bearer({ aal: 'aal2' })).expect(403)).body.error.code).toBe('STAFF_ONLY');
      const staff = await staffUser();
      expect((await http().get('/v1/admin/waitlist').set('Authorization', await staff.bearer()).expect(401)).body.error.code).toBe('MFA_REQUIRED');
      await http().get('/v1/admin/waitlist').set('Authorization', await staff.staffBearer()).expect(200);
    });

    it('lists the ranked waitlist with masked contacts and consent flags', async () => {
      const staff = await staffUser();
      const response = await http().get('/v1/admin/waitlist?limit=200').set('Authorization', await staff.staffBearer()).expect(200);
      const rows = response.body.data as Array<Record<string, unknown>>;
      expect(rows.length).toBeGreaterThan(3);
      expect(rows.map((row) => row.position)).toEqual(rows.map((_, index) => index + 1));
      const scores = rows.map((row) => row.score as number);
      expect([...scores].sort((a, b) => b - a)).toEqual(scores);
      expect(rows.every((row) => typeof row.emailMasked === 'string' && (row.emailMasked as string).includes('***'))).toBe(true);
      expect(JSON.stringify(rows)).not.toMatch(/@example\.in/);
      expect(rows.some((row) => (row.marketingConsent as { whatsapp: boolean }).whatsapp)).toBe(true);
      expect(rows.some((row) => (row.referredCount as number) === 1)).toBe(true);
    });

    it('invites the top sellers as a cohort and grants seller access on redemption', async () => {
      const staff = await staffUser();
      const email = randomEmail('top');
      const joined = waitlistJoinResultSchema.parse((await joinWaitlist(sellerBody({ email, plannedMonth: monthFromNow(0) })).expect(200)).body.data);
      // One referred maker lifts it above every other entry (127 + 10).
      await joinWaitlist(sellerBody({ referrerCode: joined.referralCode })).expect(200);
      const top = await db.waitlistEntry.findFirstOrThrow({ where: { emailNormalized: email } });
      expect(top.score).toBe(137);

      const cohort = await http()
        .post('/v1/admin/waitlist/invitations')
        .set('Authorization', await staff.staffBearer())
        .send({ cohort: 'pilot-2027-01-w1', limit: 2 })
        .expect(200);
      const invited = cohort.body.data.invited as Array<{ waitlistEntryId: string; inviteCodeId: string; code: string }>;
      expect(invited).toHaveLength(2);
      expect(invited[0]!.waitlistEntryId).toBe(top.id);
      const mine = invited[0]!;
      expect(mine.code).toMatch(/^HL-[0-9A-Z]{5}-[0-9A-Z]{5}$/);
      expect(await db.waitlistEntry.findUniqueOrThrow({ where: { id: top.id } })).toMatchObject({ status: 'INVITED', inviteCodeId: mine.inviteCodeId });
      expect((await outboxFor(top.id)).map((event) => event.eventType)).toEqual(['waitlist.joined', 'waitlist.invited']);
      expect(await db.auditLog.count({ where: { action: 'growth.waitlist_cohort_invited', actorId: staff.id } })).toBe(1);

      // The invited maker signs up with the same email and redeems the code.
      const maker = await provisionedUser({ email });
      const redeemed = await http().post('/v1/invite-codes/redeem').set('Authorization', await maker.bearer()).send({ code: mine.code.toLowerCase() }).expect(200);
      expect(redeemed.body.data).toEqual({ role: 'SELLER', cohort: 'pilot-2027-01-w1', sellerAccessGranted: true, alreadyRedeemed: false });
      expect((await db.user.findUniqueOrThrow({ where: { id: maker.id } })).sellerAccessGrantedAt).not.toBeNull();
      expect(await db.waitlistEntry.findUniqueOrThrow({ where: { id: top.id } })).toMatchObject({ status: 'CONVERTED', convertedUserId: maker.id });
      expect((await db.inviteCode.findUniqueOrThrow({ where: { id: mine.inviteCodeId } })).uses).toBe(1);
      expect((await outboxFor(mine.inviteCodeId)).map((event) => [event.eventType, event.payload])).toEqual([
        ['invite_code.redeemed', { inviteCodeId: mine.inviteCodeId, userId: maker.id, role: 'SELLER' }],
      ]);

      // Idempotent for the same user; the single use is gone for anyone else.
      const repeat = await http().post('/v1/invite-codes/redeem').set('Authorization', await maker.bearer()).send({ code: mine.code }).expect(200);
      expect(repeat.body.data).toMatchObject({ sellerAccessGranted: true, alreadyRedeemed: true });
      const other = await provisionedUser();
      expect((await http().post('/v1/invite-codes/redeem').set('Authorization', await other.bearer()).send({ code: mine.code }).expect(410)).body.error.code).toBe('INVITE_EXPIRED');
      expect((await db.inviteCode.findUniqueOrThrow({ where: { id: mine.inviteCodeId } })).uses).toBe(1);
    });

    it('creates, lists and disables free-standing codes; rejects unknown, expired and used-up codes', async () => {
      const staff = await staffUser();
      const created = await http()
        .post('/v1/admin/invite-codes')
        .set('Authorization', await staff.staffBearer())
        .send({ role: 'SELLER', cohort: 'incubator-a', count: 2, maxUses: 2 })
        .expect(201);
      const [first, second] = created.body.data as Array<{ id: string; code: string; maxUses: number }>;
      expect(first!.maxUses).toBe(2);

      const listed = await http().get('/v1/admin/invite-codes?cohort=incubator-a').set('Authorization', await staff.staffBearer()).expect(200);
      expect((listed.body.data as Array<{ id: string }>).map((row) => row.id).sort()).toEqual([first!.id, second!.id].sort());

      const a = await provisionedUser();
      const b = await provisionedUser();
      const c = await provisionedUser();
      for (const user of [a, b]) {
        const response = await http().post('/v1/invite-codes/redeem').set('Authorization', await user.bearer()).send({ code: first!.code }).expect(200);
        expect(response.body.data).toMatchObject({ sellerAccessGranted: true, alreadyRedeemed: false });
      }
      expect((await http().post('/v1/invite-codes/redeem').set('Authorization', await c.bearer()).send({ code: first!.code }).expect(410)).body.error.code).toBe('INVITE_EXPIRED');

      await http().post(`/v1/admin/invite-codes/${second!.id}/disable`).set('Authorization', await staff.staffBearer()).expect(200);
      expect((await http().post('/v1/invite-codes/redeem').set('Authorization', await c.bearer()).send({ code: second!.code }).expect(404)).body.error.code).toBe('NOT_FOUND');
      expect((await http().post('/v1/invite-codes/redeem').set('Authorization', await c.bearer()).send({ code: 'HL-NOPE0-NOPE0' }).expect(404)).body.error.code).toBe('NOT_FOUND');

      const expired = await db.inviteCode.create({
        data: { code: `HL-EXP${randomUUID().slice(0, 4).toUpperCase()}`, role: 'SELLER', expiresAt: new Date(Date.now() - 1000), createdById: staff.id },
      });
      expect((await http().post('/v1/invite-codes/redeem').set('Authorization', await c.bearer()).send({ code: expired.code }).expect(410)).body.error.code).toBe('INVITE_EXPIRED');
      expect((await db.user.findUniqueOrThrow({ where: { id: c.id } })).sellerAccessGrantedAt).toBeNull();

      const buyerCode = await db.inviteCode.create({ data: { code: `HL-BUY${randomUUID().slice(0, 4).toUpperCase()}`, role: 'BUYER', createdById: staff.id } });
      const buyerRedeem = await http().post('/v1/invite-codes/redeem').set('Authorization', await c.bearer()).send({ code: buyerCode.code }).expect(200);
      expect(buyerRedeem.body.data).toMatchObject({ role: 'BUYER', sellerAccessGranted: false, alreadyRedeemed: false });
    });

    it('requires a provisioned user to redeem', async () => {
      const unknownId = randomUUID();
      const response = await http().post('/v1/invite-codes/redeem').set('Authorization', `Bearer ${await token({ sub: unknownId, phone: randomPhone() })}`).send({ code: 'HL-AAAAA-AAAAA' });
      expect([401, 403]).toContain(response.status);
    });
  });

  describe('referrals', () => {
    it('gives each user one buyer referral code and records who referred whom', async () => {
      const referrer = await provisionedUser();
      const first = await http().get('/v1/referrals/code').set('Authorization', await referrer.bearer()).expect(200);
      expect(first.body.data).toMatchObject({ programme: 'buyer_to_buyer', shareUrl: `https://hunchlabs.test/for-buyers?ref=${first.body.data.code}` });
      expect(first.body.data.code).toMatch(/^[0-9A-Z]{8}$/);
      const second = await http().get('/v1/referrals/code').set('Authorization', await referrer.bearer()).expect(200);
      expect(second.body.data.code).toBe(first.body.data.code);
      const code = first.body.data.code as string;

      const self = await http().post('/v1/referrals/attribute').set('Authorization', await referrer.bearer()).send({ code }).expect(200);
      expect(self.body.data).toEqual({ attributed: false, outcome: 'SELF_REFERRAL', programme: 'buyer_to_buyer' });

      const friend = await provisionedUser();
      const attributed = await http().post('/v1/referrals/attribute').set('Authorization', await friend.bearer()).send({ code: code.toLowerCase() }).expect(200);
      expect(attributed.body.data).toEqual({ attributed: true, outcome: 'ATTRIBUTED', programme: 'buyer_to_buyer' });
      const row = await db.referralAttribution.findFirstOrThrow({ where: { refereeUserId: friend.id } });
      expect(row).toMatchObject({ programme: 'buyer_to_buyer', status: 'PENDING', qualifiedAt: null });
      expect((await outboxFor(row.id)).map((event) => [event.eventType, event.payload])).toEqual([
        ['referral.attributed', { referralAttributionId: row.id, referralCodeId: row.referralCodeId, refereeUserId: friend.id, programme: 'buyer_to_buyer' }],
      ]);

      const repeat = await http().post('/v1/referrals/attribute').set('Authorization', await friend.bearer()).send({ code }).expect(200);
      expect(repeat.body.data.outcome).toBe('ALREADY_ATTRIBUTED');
      const missing = await http().post('/v1/referrals/attribute').set('Authorization', await friend.bearer()).send({ code: 'ZZZZZZZZ' }).expect(200);
      expect(missing.body.data).toEqual({ attributed: false, outcome: 'CODE_NOT_FOUND', programme: null });

      const oldUser = await provisionedUser({ createdAt: new Date(Date.now() - 31 * DAY_MS) });
      const late = await http().post('/v1/referrals/attribute').set('Authorization', await oldUser.bearer()).send({ code }).expect(200);
      expect(late.body.data.outcome).toBe('WINDOW_CLOSED');
      expect(await db.referralAttribution.count({ where: { refereeUserId: oldUser.id } })).toBe(0);
    });

    it('gives each organisation a seller code; outsiders see 404 and members cannot refer themselves', async () => {
      const owner = await provisionedUser();
      const outsider = await provisionedUser();
      const organisation = await db.organisation.create({
        data: { displayName: 'Ghee Co', slug: `ghee-${randomUUID().slice(0, 8)}`, createdById: owner.id },
      });
      await db.membership.create({ data: { organisationId: organisation.id, userId: owner.id, role: 'OWNER', joinedAt: new Date() } });

      const response = await http().get(`/v1/organisations/${organisation.id}/referral-code`).set('Authorization', await owner.bearer()).expect(200);
      expect(response.body.data).toMatchObject({ programme: 'seller_to_seller' });
      expect(response.body.data.shareUrl).toBe(`https://hunchlabs.test/waitlist?ref=${response.body.data.code}`);
      // Non-members get 404 (platform convention: a tenant's existence is not revealed).
      await http().get(`/v1/organisations/${organisation.id}/referral-code`).set('Authorization', await outsider.bearer()).expect(404);

      const self = await http().post('/v1/referrals/attribute').set('Authorization', await owner.bearer()).send({ code: response.body.data.code }).expect(200);
      expect(self.body.data.outcome).toBe('SELF_REFERRAL');
    });

    it('attributes a seller referral captured on the waitlist when the invite is redeemed, then links the new organisation', async () => {
      const staff = await staffUser();
      const referrerOwner = await provisionedUser();
      const referrerOrg = await db.organisation.create({
        data: { displayName: 'Referrer Brand', slug: `ref-${randomUUID().slice(0, 8)}`, createdById: referrerOwner.id },
      });
      await db.membership.create({ data: { organisationId: referrerOrg.id, userId: referrerOwner.id, role: 'OWNER', joinedAt: new Date() } });
      const orgCode = (await http().get(`/v1/organisations/${referrerOrg.id}/referral-code`).set('Authorization', await referrerOwner.bearer()).expect(200)).body.data.code as string;

      const email = randomEmail('referred');
      await joinWaitlist(sellerBody({ email, referrerCode: orgCode.toLowerCase() })).expect(200);
      const entry = await db.waitlistEntry.findFirstOrThrow({ where: { emailNormalized: email } });
      expect(entry.referrerCode).toBe(orgCode);

      const code = await db.inviteCode.create({ data: { code: `HL-REF${randomUUID().slice(0, 4).toUpperCase()}`, role: 'SELLER', createdById: staff.id } });
      await db.waitlistEntry.update({ where: { id: entry.id }, data: { status: 'INVITED', inviteCodeId: code.id } });

      const maker = await provisionedUser({ email });
      await http().post('/v1/invite-codes/redeem').set('Authorization', await maker.bearer()).send({ code: code.code }).expect(200);
      const attribution = await db.referralAttribution.findFirstOrThrow({ where: { refereeUserId: maker.id } });
      expect(attribution).toMatchObject({ programme: 'seller_to_seller', status: 'PENDING', refereeOrganisationId: null });

      const newOrg = await db.organisation.create({ data: { displayName: 'New Maker', slug: `new-${randomUUID().slice(0, 8)}`, createdById: maker.id } });
      const prisma = app.get(PrismaService);
      const linked = await prisma.$transaction((tx) => app.get(ReferralService).linkOrganisation(tx, { userId: maker.id, organisationId: newOrg.id }));
      expect(linked).toBe(true);
      expect((await db.referralAttribution.findUniqueOrThrow({ where: { id: attribution.id } })).refereeOrganisationId).toBe(newOrg.id);
    });
  });
});
