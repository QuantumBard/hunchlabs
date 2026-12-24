import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Controller, Get, type INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { TenantContext } from '@hunchlabs/auth';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';
import { PrismaClient } from '@hunchlabs/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type DevKeyPair, type DevTokenClaims, generateDevKeyPair, mintDevToken, writeDevKeys } from '../../scripts/dev-auth';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { loadApiEnv } from '../../src/config/api-config.module';
import { OutboxService } from '../../src/infrastructure/platform/outbox.service';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';
import {
  CurrentTenant,
  MembershipService,
  Public,
  RequirePermission,
  RequirePermissions,
  RequirePlatformPermissions,
  RequireStepUp,
  RequireTenant,
  RequireVerified,
} from '../../src/modules/identity';

const TERMS = DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService;
const PRIVACY = DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice;
const WEB_ORIGIN = 'http://localhost:3000';

/** Test-only routes exercising the decorators other modules will use. */
@Controller('probe')
class ProbeController {
  @Public()
  @Get('public')
  open() {
    return { data: 'public' };
  }

  @Get('orgs/:organisationId/products')
  @RequirePermissions('product:write')
  products(@CurrentTenant() tenant: TenantContext) {
    return { data: tenant };
  }

  @Get('tenant')
  @RequireTenant()
  tenant(@CurrentTenant() tenant: TenantContext) {
    return { data: tenant };
  }

  @Post('orgs/:organisationId/payout-account')
  @RequirePermission('payout_account:manage')
  @RequireStepUp('CHANGE_PAYOUT_ACCOUNT')
  payoutAccount() {
    return { data: 'changed' };
  }

  @Get('admin/payouts')
  @RequirePlatformPermissions('admin.payout:approve')
  adminPayouts() {
    return { data: 'payouts' };
  }

  @Post('checkout')
  @RequireVerified('phone')
  checkout() {
    return { data: 'checkout' };
  }
}

describe('identity API (integration)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let keys: DevKeyPair;
  let keysDir: string;

  const token = (claims: DevTokenClaims) => mintDevToken(keys.privateJwk, claims);
  const http = () => request(app.getHttpServer());
  const bootstrapBody = { termsVersion: TERMS, privacyVersion: PRIVACY, ageConfirmed: true };

  async function provisionedUser(options: { termsVersion?: string; status?: 'ACTIVE' | 'SUSPENDED' } = {}) {
    const id = randomUUID();
    const phone = `+9198${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;
    await db.user.create({
      data: {
        id,
        authSubjectId: id,
        phoneE164: phone,
        phoneVerifiedAt: new Date(),
        ageConfirmedAt: new Date(),
        status: options.status ?? 'ACTIVE',
        consentRecords: {
          create: [
            { subjectType: 'USER', subjectId: id, purpose: 'terms_of_service', action: 'GRANTED', noticeVersion: options.termsVersion ?? TERMS, surface: 'test' },
            { subjectType: 'USER', subjectId: id, purpose: 'privacy_notice', action: 'GRANTED', noticeVersion: PRIVACY, surface: 'test' },
          ],
        },
      },
    });
    return { id, phone };
  }

  async function organisationWith(members: Array<{ userId: string; role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'OPERATIONS' | 'VIEWER' }>) {
    const organisation = await db.organisation.create({
      data: { displayName: 'Probe Org', slug: `probe-${randomUUID().slice(0, 8)}`, createdById: members[0]!.userId },
    });
    for (const member of members) {
      await db.membership.create({ data: { organisationId: organisation.id, userId: member.userId, role: member.role, joinedAt: new Date() } });
    }
    return organisation.id;
  }

  beforeAll(async () => {
    keysDir = mkdtempSync(join(tmpdir(), 'hl-api-auth-'));
    keys = await generateDevKeyPair('test-key');
    const { jwksFile } = writeDevKeys(keysDir, keys);
    const env = loadApiEnv({
      NODE_ENV: 'test',
      APP_ENV: 'ci',
      DATABASE_URL: process.env.DATABASE_URL,
      ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key',
      AUTH_DEV_JWKS_FILE: jwksFile,
      ALLOWED_ORIGINS: `${WEB_ORIGIN},http://localhost:3001`,
      REDIS_URL: 'redis://127.0.0.1:1',
      GIT_SHA: 'abc1234',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forEnv(env)], controllers: [ProbeController] }).compile();
    app = moduleRef.createNestApplication({ logger: ['error'] });
    configureApp(app, env);
    await app.init();
    db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL! });
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    rmSync(keysDir, { recursive: true, force: true });
  });

  describe('platform plumbing', () => {
    it('serves /v1/health publicly with the git sha and a request id', async () => {
      const response = await http().get('/v1/health').set('X-Request-Id', 'req_test_1').expect(200);
      expect(response.body).toMatchObject({ data: { status: 'ok', gitSha: 'abc1234' }, requestId: 'req_test_1' });
      expect(response.headers['x-request-id']).toBe('req_test_1');
    });

    it('reports /v1/ready as 503 when Redis is unreachable', async () => {
      const response = await http().get('/v1/ready').expect(503);
      expect(response.body.data).toMatchObject({ status: 'not_ready', dependencies: { database: 'ok', redis: 'error' } });
    });

    it('wraps unknown routes in the error envelope', async () => {
      const response = await http().get('/v1/does-not-exist').expect(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
      expect(response.body.requestId).toMatch(/^req_/);
    });

    it('allows exactly the configured origins, without credentials', async () => {
      const allowed = await http()
        .options('/v1/me')
        .set('Origin', WEB_ORIGIN)
        .set('Access-Control-Request-Method', 'GET')
        .set('Access-Control-Request-Headers', 'authorization,x-organisation-id');
      expect(allowed.status).toBe(204);
      expect(allowed.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
      expect(allowed.headers['access-control-allow-credentials']).toBeUndefined();
      expect(allowed.headers['access-control-allow-headers']).toContain('X-Organisation-Id');

      const denied = await http().options('/v1/me').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
      expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('authentication', () => {
    it('requires a bearer token unless the route is @Public', async () => {
      expect((await http().get('/v1/me').expect(401)).body.error.code).toBe('AUTH_REQUIRED');
      await http().get('/v1/probe/public').expect(200);
    });

    it('rejects tokens from another issuer, expired tokens and anonymous users', async () => {
      const sub = randomUUID();
      for (const claims of [
        { sub, issuer: 'http://localhost:54321/auth/v1' },
        { sub, ttlSec: -300 },
        { sub, isAnonymous: true },
        { sub, role: 'anon' },
      ]) {
        const response = await http().get('/v1/me').set('Authorization', `Bearer ${await token(claims)}`).expect(401);
        expect(response.body.error.code).toBe('AUTH_REQUIRED');
      }
    });

    it('rejects suspended accounts', async () => {
      const user = await provisionedUser({ status: 'SUSPENDED' });
      const response = await http().get('/v1/me').set('Authorization', `Bearer ${await token({ sub: user.id, phone: user.phone })}`).expect(403);
      expect(response.body.error.code).toBe('ACCOUNT_SUSPENDED');
    });
  });

  describe('/v1/me and JIT bootstrap', () => {
    it('reports an unprovisioned user, then provisions atomically and idempotently', async () => {
      const sub = randomUUID();
      const phone = '+919876543210'.replace(/\d{4}$/, String(1000 + Math.floor(Math.random() * 8999)));
      const bearer = `Bearer ${await token({ sub, phone, provider: 'phone' })}`;

      const before = await http().get('/v1/me').set('Authorization', bearer).expect(200);
      expect(before.body.data).toMatchObject({
        provisioned: false,
        needsConsent: true,
        user: null,
        auth: { userId: sub, phone },
        requiredConsents: [
          { purpose: 'terms_of_service', currentVersion: TERMS, acceptedVersion: null },
          { purpose: 'privacy_notice', currentVersion: PRIVACY, acceptedVersion: null },
        ],
      });
      expect((await http().patch('/v1/me').set('Authorization', bearer).send({ name: 'X' }).expect(403)).body.error.code).toBe(
        'ACCOUNT_NOT_PROVISIONED',
      );

      // Validation: the 18+ box must be ticked; versions must be current.
      const invalid = await http().post('/v1/me/bootstrap').set('Authorization', bearer).send({ ...bootstrapBody, ageConfirmed: false }).expect(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
      expect(invalid.body.error.fieldErrors[0].path).toBe('ageConfirmed');
      const stale = await http().post('/v1/me/bootstrap').set('Authorization', bearer).send({ ...bootstrapBody, termsVersion: 'tos-2020-01' }).expect(409);
      expect(stale.body.error).toMatchObject({ code: 'CONSENT_VERSION_MISMATCH', details: { currentVersions: { termsOfService: TERMS } } });
      expect(await db.user.count({ where: { id: sub } })).toBe(0);

      const created = await http()
        .post('/v1/me/bootstrap')
        .set('Authorization', bearer)
        .send({ ...bootstrapBody, name: 'Ravi', primaryIntent: 'BUYER', marketing: { whatsapp: true, email: false }, attribution: { firstTouch: { channel: 'whatsapp', utmSource: 'kora' } } })
        .expect(201);
      expect(created.body.data).toMatchObject({
        provisioned: true,
        needsConsent: false,
        user: { id: sub, name: 'Ravi', phone, phoneVerified: true, ageConfirmed: true, primaryIntent: 'BUYER', status: 'ACTIVE' },
        memberships: [],
        platform: { roles: [], permissions: [] },
      });

      const user = await db.user.findUniqueOrThrow({ where: { id: sub }, include: { identities: true } });
      expect(user).toMatchObject({ authSubjectId: sub, signupMethod: 'phone_otp', phoneE164: phone, emailNormalized: null });
      expect(user.identities.map((identity) => identity.provider)).toEqual(['phone']);
      const consents = await db.consentRecord.findMany({ where: { subjectId: sub }, orderBy: { purpose: 'asc' } });
      expect(consents.map((consent) => [consent.purpose, consent.channel, consent.noticeVersion])).toEqual([
        ['hunchlabs_marketing', 'whatsapp', PRIVACY],
        ['privacy_notice', null, PRIVACY],
        ['terms_of_service', null, TERMS],
      ]);
      expect(consents.every((consent) => typeof (consent.evidence as { ipHash?: string }).ipHash === 'string')).toBe(true);
      expect(JSON.stringify(consents.map((consent) => consent.evidence))).not.toContain('127.0.0.1');

      const events = await db.outboxEvent.findMany({ where: { OR: [{ aggregateId: sub }, { aggregateId: { in: consents.map((consent) => consent.id) } }] } });
      expect(events.map((event) => event.eventType).sort()).toEqual(['consent.granted', 'consent.granted', 'consent.granted', 'user.registered']);
      const registered = events.find((event) => event.eventType === 'user.registered')!;
      expect(registered.payload).toMatchObject({ userId: sub, signupMethod: 'phone_otp', primaryIntent: 'BUYER' });
      expect(JSON.stringify(registered.payload)).not.toContain(phone);

      // Repeat: 200, nothing new.
      await http().post('/v1/me/bootstrap').set('Authorization', bearer).send(bootstrapBody).expect(200);
      expect(await db.consentRecord.count({ where: { subjectId: sub } })).toBe(3);
      expect(await db.outboxEvent.count({ where: { aggregateId: sub, eventType: 'user.registered' } })).toBe(1);

      // Now a consented user: PATCH works and emits user.intent_set on change.
      const patched = await http().patch('/v1/me').set('Authorization', bearer).send({ primaryIntent: 'SELLER', locale: 'hi-IN' }).expect(200);
      expect(patched.body.data.user).toMatchObject({ primaryIntent: 'SELLER', locale: 'hi-IN' });
      expect(await db.outboxEvent.count({ where: { aggregateId: sub, eventType: 'user.intent_set' } })).toBe(1);
    });

    it('does not copy unverified contacts and refuses a contact owned by another account', async () => {
      const sub = randomUUID();
      const email = `unverified-${sub.slice(0, 8)}@example.com`;
      await http()
        .post('/v1/me/bootstrap')
        .set('Authorization', `Bearer ${await token({ sub, email, emailVerified: false, provider: 'email' })}`)
        .send(bootstrapBody)
        .expect(201);
      expect(await db.user.findUniqueOrThrow({ where: { id: sub } })).toMatchObject({ emailNormalized: null, emailVerifiedAt: null });

      const owner = await provisionedUser();
      const squatter = randomUUID();
      const response = await http()
        .post('/v1/me/bootstrap')
        .set('Authorization', `Bearer ${await token({ sub: squatter, phone: owner.phone, provider: 'phone' })}`)
        .send(bootstrapBody)
        .expect(409);
      expect(response.body.error.code).toBe('CONTACT_ALREADY_LINKED');
      expect(await db.user.count({ where: { id: squatter } })).toBe(0);
    });

    it('gates everything but /v1/me on the current Terms version and accepts re-consent', async () => {
      const user = await provisionedUser({ termsVersion: 'tos-2025-01' });
      const bearer = `Bearer ${await token({ sub: user.id, phone: user.phone })}`;

      const me = await http().get('/v1/me').set('Authorization', bearer).expect(200);
      expect(me.body.data).toMatchObject({ provisioned: true, needsConsent: true });
      expect((await http().get('/v1/me/buyer-profile').set('Authorization', bearer).expect(403)).body.error.code).toBe('CONSENT_REQUIRED');

      const mismatch = await http().post('/v1/me/consents').set('Authorization', bearer).send({ purpose: 'terms_of_service', action: 'GRANTED', noticeVersion: 'tos-2025-01' });
      expect(mismatch.status).toBe(409);
      const cannotWithdraw = await http().post('/v1/me/consents').set('Authorization', bearer).send({ purpose: 'privacy_notice', action: 'WITHDRAWN', noticeVersion: PRIVACY });
      expect(cannotWithdraw.status).toBe(422);

      const consented = await http().post('/v1/me/consents').set('Authorization', bearer).send({ purpose: 'terms_of_service', action: 'GRANTED', noticeVersion: TERMS }).expect(200);
      expect(consented.body.data.consents).toEqual(
        expect.arrayContaining([expect.objectContaining({ purpose: 'terms_of_service', granted: true, noticeVersion: TERMS })]),
      );
      await http().get('/v1/me/buyer-profile').set('Authorization', bearer).expect(200);

      // Marketing opt-in then withdrawal: append-only rows, latest wins.
      await http().post('/v1/me/consents').set('Authorization', bearer).send({ purpose: 'hunchlabs_marketing', channel: 'email', action: 'GRANTED', noticeVersion: PRIVACY }).expect(200);
      const withdrawn = await http().post('/v1/me/consents').set('Authorization', bearer).send({ purpose: 'hunchlabs_marketing', channel: 'email', action: 'WITHDRAWN', noticeVersion: PRIVACY }).expect(200);
      expect(withdrawn.body.data.consents).toEqual(expect.arrayContaining([expect.objectContaining({ purpose: 'hunchlabs_marketing', channel: 'email', granted: false })]));
      expect(await db.consentRecord.count({ where: { subjectId: user.id, purpose: 'hunchlabs_marketing' } })).toBe(2);
      expect(await db.outboxEvent.count({ where: { eventType: 'consent.withdrawn', payload: { path: ['subjectId'], equals: user.id } } })).toBe(1);
    });

    it('stores the buyer profile and emits user.profile_completed once', async () => {
      const user = await provisionedUser();
      const bearer = `Bearer ${await token({ sub: user.id, phone: user.phone })}`;
      expect((await http().get('/v1/me/buyer-profile').set('Authorization', bearer).expect(200)).body.data).toEqual({ city: null, stateCode: null, interests: [], updatedAt: null });
      await http().put('/v1/me/buyer-profile').set('Authorization', bearer).send({ city: 'Pune', stateCode: 'MH' }).expect(200);
      const updated = await http().put('/v1/me/buyer-profile').set('Authorization', bearer).send({ city: 'Mumbai' }).expect(200);
      expect(updated.body.data).toMatchObject({ city: 'Mumbai', stateCode: 'MH' });
      expect(await db.outboxEvent.count({ where: { aggregateId: user.id, eventType: 'user.profile_completed' } })).toBe(1);
    });
  });

  describe('tenant, permission, staff, step-up and verified guards', () => {
    it('404s non-members, 403s missing permissions and lists memberships on /v1/me', async () => {
      const owner = await provisionedUser();
      const viewer = await provisionedUser();
      const manager = await provisionedUser();
      const outsider = await provisionedUser();
      const organisationId = await organisationWith([
        { userId: owner.id, role: 'OWNER' },
        { userId: viewer.id, role: 'VIEWER' },
        { userId: manager.id, role: 'MANAGER' },
      ]);
      const bearerFor = async (user: { id: string; phone: string }) => `Bearer ${await token({ sub: user.id, phone: user.phone })}`;
      const path = `/v1/probe/orgs/${organisationId}/products`;

      expect((await http().get(path).set('Authorization', await bearerFor(outsider)).expect(404)).body.error.code).toBe('NOT_FOUND');
      await http().get(`/v1/probe/orgs/not-a-uuid/products`).set('Authorization', await bearerFor(owner)).expect(404);
      const denied = await http().get(path).set('Authorization', await bearerFor(viewer)).expect(403);
      expect(denied.body.error).toMatchObject({ code: 'PERMISSION_DENIED', details: { required: ['product:write'] } });
      const allowed = await http().get(path).set('Authorization', await bearerFor(manager)).expect(200);
      expect(allowed.body.data).toMatchObject({ organisationId, userId: manager.id, role: 'MANAGER' });

      // Header-based tenant resolution, and header/param mismatch.
      const byHeader = await http().get('/v1/probe/tenant').set('Authorization', await bearerFor(viewer)).set('X-Organisation-Id', organisationId).expect(200);
      expect(byHeader.body.data.role).toBe('VIEWER');
      await http().get('/v1/probe/tenant').set('Authorization', await bearerFor(viewer)).expect(400);
      await http().get(path).set('Authorization', await bearerFor(manager)).set('X-Organisation-Id', randomUUID()).expect(400);

      const me = await http().get('/v1/me').set('Authorization', await bearerFor(owner)).expect(200);
      expect(me.body.data.memberships).toEqual([
        expect.objectContaining({ organisationId, role: 'OWNER', permissions: expect.arrayContaining(['payout_account:manage']) }),
      ]);
    });

    it('requires a fresh TOTP step-up for OWNER payout account changes', async () => {
      const owner = await provisionedUser();
      const organisationId = await organisationWith([{ userId: owner.id, role: 'OWNER' }]);
      const path = `/v1/probe/orgs/${organisationId}/payout-account`;

      const aal1 = await http().post(path).set('Authorization', `Bearer ${await token({ sub: owner.id, phone: owner.phone })}`).expect(401);
      expect(aal1.body.error).toMatchObject({ code: 'STEP_UP_REQUIRED', details: { requiredAal: 'aal2', maxAgeSec: 300, action: 'CHANGE_PAYOUT_ACCOUNT' } });
      await http()
        .post(path)
        .set('Authorization', `Bearer ${await token({ sub: owner.id, phone: owner.phone, aal: 'aal2', totpSecondsAgo: 600 })}`)
        .expect(401);
      await http()
        .post(path)
        .set('Authorization', `Bearer ${await token({ sub: owner.id, phone: owner.phone, aal: 'aal2', totpSecondsAgo: 20 })}`)
        .expect(201);
    });

    it('requires a platform role, aal2 and the specific platform permission on staff routes', async () => {
      const staff = await provisionedUser();
      await db.platformRoleAssignment.create({ data: { userId: staff.id, role: 'FINANCE', grantedById: staff.id } });
      const buyer = await provisionedUser();

      expect((await http().get('/v1/probe/admin/payouts').set('Authorization', `Bearer ${await token({ sub: buyer.id, phone: buyer.phone, aal: 'aal2' })}`).expect(403)).body.error.code).toBe('STAFF_ONLY');
      expect((await http().get('/v1/probe/admin/payouts').set('Authorization', `Bearer ${await token({ sub: staff.id, phone: staff.phone })}`).expect(401)).body.error.code).toBe('MFA_REQUIRED');
      await http().get('/v1/probe/admin/payouts').set('Authorization', `Bearer ${await token({ sub: staff.id, phone: staff.phone, aal: 'aal2' })}`).expect(200);

      const me = await http().get('/v1/me').set('Authorization', `Bearer ${await token({ sub: staff.id, phone: staff.phone, aal: 'aal2' })}`).expect(200);
      expect(me.body.data.platform.roles).toEqual(['FINANCE']);
      expect(me.body.data.session).toMatchObject({ aal: 'aal2', mfaVerified: true, mfaEnrolled: true });

      // Revoked roles stop counting immediately.
      await db.platformRoleAssignment.updateMany({ where: { userId: staff.id }, data: { revokedAt: new Date(), revokedById: staff.id } });
      await http().get('/v1/probe/admin/payouts').set('Authorization', `Bearer ${await token({ sub: staff.id, phone: staff.phone, aal: 'aal2' })}`).expect(403);
    });

    it('requires a verified phone for checkout-style routes', async () => {
      const sub = randomUUID();
      const email = `buyer-${sub.slice(0, 8)}@example.com`;
      const bearer = `Bearer ${await token({ sub, email, provider: 'email' })}`;
      await http().post('/v1/me/bootstrap').set('Authorization', bearer).send(bootstrapBody).expect(201);
      expect((await http().post('/v1/probe/checkout').set('Authorization', bearer).expect(403)).body.error.code).toBe('PHONE_VERIFICATION_REQUIRED');
      const verifiedUser = await provisionedUser();
      await http().post('/v1/probe/checkout').set('Authorization', `Bearer ${await token({ sub: verifiedUser.id, phone: verifiedUser.phone })}`).expect(201);
    });
  });

  describe('services exported to other modules', () => {
    it('MembershipService.addOwner writes membership, outbox event and audit row in the caller transaction', async () => {
      const user = await provisionedUser();
      const prisma = app.get(PrismaService);
      const memberships = app.get(MembershipService);
      const { organisationId, membershipId } = await prisma.$transaction(async (tx) => {
        const organisation = await tx.organisation.create({ data: { displayName: 'Owner Co', slug: `owner-${randomUUID().slice(0, 8)}`, createdById: user.id } });
        const result = await memberships.addOwner(tx, organisation.id, user.id, { requestId: 'req_test_owner' });
        return { organisationId: organisation.id, membershipId: result.membershipId };
      });
      expect(await db.membership.findUniqueOrThrow({ where: { id: membershipId } })).toMatchObject({ role: 'OWNER', status: 'ACTIVE', organisationId });
      expect(await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: membershipId } })).toMatchObject({ eventType: 'membership.created', aggregateType: 'Membership' });
      expect(await db.auditLog.count({ where: { resourceId: membershipId, action: 'membership.created', requestId: 'req_test_owner' } })).toBe(1);

      // Rolled back together when the caller's transaction fails.
      const other = await provisionedUser();
      await expect(
        prisma.$transaction(async (tx) => {
          const organisation = await tx.organisation.create({ data: { displayName: 'Rollback Co', slug: `rollback-${randomUUID().slice(0, 8)}`, createdById: other.id } });
          await memberships.addOwner(tx, organisation.id, other.id, { requestId: 'req_test_rollback' });
          throw new Error('abort');
        }),
      ).rejects.toThrow('abort');
      expect(await db.membership.count({ where: { userId: other.id } })).toBe(0);
      expect(await db.auditLog.count({ where: { requestId: 'req_test_rollback' } })).toBe(0);
    });

    it('OutboxService rejects payloads that do not match the strict event schema (no PII leaks)', async () => {
      const prisma = app.get(PrismaService);
      const outbox = app.get(OutboxService);
      const userId = randomUUID();
      await expect(
        prisma.$transaction((tx) =>
          outbox.append(tx, {
            eventType: 'user.intent_set',
            aggregateId: userId,
            payload: { userId, primaryIntent: 'BUYER', phone: '+919800000000' } as never,
          }),
        ),
      ).rejects.toThrow();
      expect(await db.outboxEvent.count({ where: { aggregateId: userId } })).toBe(0);
    });
  });
});
