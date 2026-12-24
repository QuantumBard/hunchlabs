import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';
import type { PlatformRole } from '@hunchlabs/contracts';
import { PrismaClient } from '@hunchlabs/database';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type DevKeyPair, type DevTokenClaims, generateDevKeyPair, mintDevToken, writeDevKeys } from '../../scripts/dev-auth';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { loadApiEnv } from '../../src/config/api-config.module';
import { AUTH_ADMIN_PORT } from '../../src/modules/admin-identity/admin-identity.constants';
import type { MockAuthAdmin } from '../../src/modules/admin-identity/infrastructure/auth-admin.port';

const TERMS = DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService;
const PRIVACY = DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice;
const STAFF_DOMAIN = 'hunchlabs.test';

describe('admin-identity API (integration)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let keys: DevKeyPair;
  let keysDir: string;
  let authAdmin: MockAuthAdmin;

  const http = () => request(app.getHttpServer());

  interface TestUser {
    id: string;
    email: string | null;
    phone: string;
  }

  const randomPhone = () => `+9197${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;

  async function createUser(options: { email?: string | null; name?: string; roles?: PlatformRole[]; grantedById?: string } = {}): Promise<TestUser> {
    const id = randomUUID();
    const phone = randomPhone();
    const email = options.email === undefined ? null : options.email;
    await db.user.create({
      data: {
        id,
        authSubjectId: id,
        name: options.name ?? 'Test Person',
        emailNormalized: email,
        emailVerifiedAt: email ? new Date() : null,
        phoneE164: phone,
        phoneVerifiedAt: new Date(),
        ageConfirmedAt: new Date(),
        consentRecords: {
          create: [
            { subjectType: 'USER', subjectId: id, purpose: 'terms_of_service', action: 'GRANTED', noticeVersion: TERMS, surface: 'test' },
            { subjectType: 'USER', subjectId: id, purpose: 'privacy_notice', action: 'GRANTED', noticeVersion: PRIVACY, surface: 'test' },
          ],
        },
      },
    });
    for (const role of options.roles ?? []) {
      await db.platformRoleAssignment.create({ data: { userId: id, role, grantedById: options.grantedById ?? id, reason: 'test fixture' } });
    }
    return { id, email, phone };
  }

  const staff = (roles: PlatformRole[], name = 'Staff Member') => createUser({ email: `${name.toLowerCase().replace(/\s+/g, '.')}.${randomUUID().slice(0, 6)}@${STAFF_DOMAIN}`, name, roles });

  async function bearer(user: TestUser, claims: Partial<DevTokenClaims> = {}): Promise<string> {
    const token = await mintDevToken(keys.privateJwk, {
      sub: user.id,
      email: user.email,
      phone: user.phone,
      provider: user.email ? 'google' : 'phone',
      aal: 'aal2',
      ...claims,
    });
    return `Bearer ${token}`;
  }

  beforeAll(async () => {
    keysDir = mkdtempSync(join(tmpdir(), 'hl-admin-identity-'));
    keys = await generateDevKeyPair('admin-identity-test');
    const { jwksFile } = writeDevKeys(keysDir, keys);
    const env = loadApiEnv({
      NODE_ENV: 'test',
      APP_ENV: 'ci',
      DATABASE_URL: process.env.DATABASE_URL,
      ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key',
      AUTH_DEV_JWKS_FILE: jwksFile,
      ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:3001',
      REDIS_URL: 'redis://127.0.0.1:1',
      STAFF_EMAIL_DOMAINS: STAFF_DOMAIN,
      GIT_SHA: 'abc1234',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forEnv(env)] }).compile();
    app = moduleRef.createNestApplication({ logger: ['error'] });
    configureApp(app, env);
    await app.init();
    authAdmin = app.get<MockAuthAdmin>(AUTH_ADMIN_PORT);
    db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL! });
  });

  beforeEach(() => {
    authAdmin.calls.length = 0;
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    rmSync(keysDir, { recursive: true, force: true });
  });

  describe('access gates', () => {
    it('refuses non-staff with 403 STAFF_ONLY, staff without aal2 with 401 MFA_REQUIRED', async () => {
      const buyer = await createUser();
      const support = await staff(['SUPPORT']);
      for (const path of ['/v1/admin/users', '/v1/admin/session', '/v1/admin/staff', '/v1/admin/audit-logs']) {
        expect((await http().get(path).set('Authorization', await bearer(buyer)).expect(403)).body.error.code).toBe('STAFF_ONLY');
        expect((await http().get(path).set('Authorization', await bearer(buyer, { aal: 'aal1' })).expect(403)).body.error.code).toBe('STAFF_ONLY');
        const aal1 = await http().get(path).set('Authorization', await bearer(support, { aal: 'aal1' })).expect(401);
        expect(aal1.body.error).toMatchObject({ code: 'MFA_REQUIRED', details: { requiredAal: 'aal2' } });
      }
      expect((await http().get('/v1/admin/users').expect(401)).body.error.code).toBe('AUTH_REQUIRED');
    });

    it('ignores roles held by accounts outside the staff Workspace domain', async () => {
      const outsider = await createUser({ email: `outsider-${randomUUID().slice(0, 6)}@gmail.com`, roles: ['SUPER_ADMIN'] });
      expect((await http().get('/v1/admin/session').set('Authorization', await bearer(outsider)).expect(403)).body.error.code).toBe('STAFF_ONLY');
    });

    it('enforces platform permissions per route', async () => {
      const moderator = await staff(['MODERATOR']);
      const auth = await bearer(moderator);
      expect((await http().get('/v1/admin/staff').set('Authorization', auth).expect(403)).body.error).toMatchObject({
        code: 'PERMISSION_DENIED',
        details: { required: ['admin.staff:manage'] },
      });
      expect((await http().get('/v1/admin/audit-logs').set('Authorization', auth).expect(403)).body.error.code).toBe('PERMISSION_DENIED');
      await http().get('/v1/admin/users').set('Authorization', auth).expect(200);
    });

    it('ends staff sessions after 12 hours', async () => {
      const support = await staff(['SUPPORT']);
      const old = await http().get('/v1/admin/session').set('Authorization', await bearer(support, { signedInSecondsAgo: 12 * 3600 + 60 })).expect(401);
      expect(old.body.error).toMatchObject({ code: 'SESSION_REVOKED', details: { reason: 'STAFF_SESSION_MAX_AGE' } });

      const fresh = await http().get('/v1/admin/session').set('Authorization', await bearer(support, { signedInSecondsAgo: 3600 })).expect(200);
      expect(fresh.body.data).toMatchObject({ userId: support.id, roles: ['SUPPORT'], aal: 'aal2', idleTimeoutSec: 3600 });
      expect(Date.parse(fresh.body.data.sessionExpiresAt) - Date.parse(fresh.body.data.sessionStartedAt)).toBe(12 * 3600 * 1000);
    });
  });

  describe('users', () => {
    it('searches with masked PII, matches contacts exactly and audits the search without the query', async () => {
      const support = await staff(['SUPPORT']);
      const target = await createUser({ email: `priya.${randomUUID().slice(0, 6)}@example.com`, name: 'Priya Sharma' });

      const byPhone = await http().get('/v1/admin/users').query({ q: target.phone }).set('Authorization', await bearer(support)).expect(200);
      expect(byPhone.body.data).toEqual([
        expect.objectContaining({ id: target.id, nameMasked: 'P••• S.', phoneMasked: `+91 ••••••${target.phone.slice(-4)}`, status: 'ACTIVE' }),
      ]);
      expect(JSON.stringify(byPhone.body)).not.toContain(target.phone);
      expect(JSON.stringify(byPhone.body)).not.toContain(target.email!);

      const partialPhone = await http().get('/v1/admin/users').query({ q: target.phone.slice(0, 8) }).set('Authorization', await bearer(support)).expect(200);
      expect(partialPhone.body.data.map((user: { id: string }) => user.id)).not.toContain(target.id);

      const audit = await db.auditLog.findFirstOrThrow({ where: { actorId: support.id, action: 'admin.users.searched' }, orderBy: { createdAt: 'desc' } });
      expect(audit.metadata).toMatchObject({ queryKind: 'phone' });
      expect(JSON.stringify(audit)).not.toContain(target.phone);
    });

    it('shows a masked detail view with memberships, roles and history', async () => {
      const support = await staff(['SUPPORT']);
      const target = await createUser({ email: `detail.${randomUUID().slice(0, 6)}@example.com` });
      const detail = await http().get(`/v1/admin/users/${target.id}`).set('Authorization', await bearer(support)).expect(200);
      expect(detail.body.data).toMatchObject({ id: target.id, emailVerified: true, phoneVerified: true, memberships: [], roleAssignments: [], counts: { preorders: 0, grievances: 0 } });
      expect(JSON.stringify(detail.body.data)).not.toContain(target.email!);
      expect(await db.auditLog.count({ where: { actorId: support.id, action: 'admin.user.viewed', resourceId: target.id } })).toBe(1);
      await http().get(`/v1/admin/users/${randomUUID()}`).set('Authorization', await bearer(support)).expect(404);
      expect((await http().get('/v1/admin/users/not-a-uuid').set('Authorization', await bearer(support)).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    });

    it('reveals PII only with step-up and a reason, and audits the reason', async () => {
      const support = await staff(['SUPPORT']);
      const moderator = await staff(['MODERATOR']);
      const target = await createUser({ email: `reveal.${randomUUID().slice(0, 6)}@example.com`, name: 'Reveal Me' });
      const path = `/v1/admin/users/${target.id}/pii-reveal`;
      const body = { reason: 'Buyer called about order HL-1234; confirming identity', fields: ['phone', 'email'] };

      expect((await http().post(path).set('Authorization', await bearer(moderator)).send(body).expect(403)).body.error.code).toBe('PERMISSION_DENIED');
      const stale = await http().post(path).set('Authorization', await bearer(support, { totpSecondsAgo: 600 })).send(body).expect(401);
      expect(stale.body.error).toMatchObject({ code: 'STEP_UP_REQUIRED', details: { requiredAal: 'aal2', maxAgeSec: 300, action: 'REVEAL_USER_PII' } });
      expect((await http().post(path).set('Authorization', await bearer(support)).send({ reason: 'short' }).expect(400)).body.error.fieldErrors[0].path).toBe('reason');

      const revealed = await http().post(path).set('Authorization', await bearer(support)).send(body).expect(200);
      expect(revealed.body.data).toMatchObject({ userId: target.id, phone: target.phone, email: target.email });
      expect(revealed.body.data.name).toBeUndefined();
      const audit = await db.auditLog.findFirstOrThrow({ where: { action: 'admin.user.pii_revealed', resourceId: target.id } });
      expect(audit).toMatchObject({ actorId: support.id, actorType: 'STAFF', reason: body.reason, metadata: { fields: ['phone', 'email'] } });
    });

    it('suspends and reactivates with step-up, events, bans and an immediate effect', async () => {
      const superAdmin = await staff(['SUPER_ADMIN'], 'Super One');
      const support = await staff(['SUPPORT']);
      const target = await createUser();
      const reason = { reason: 'Confirmed self-funding ring on batch B-17' };

      expect((await http().post(`/v1/admin/users/${target.id}/suspend`).set('Authorization', await bearer(support)).send(reason).expect(403)).body.error.code).toBe('PERMISSION_DENIED');
      expect(
        (await http().post(`/v1/admin/users/${superAdmin.id}/suspend`).set('Authorization', await bearer(superAdmin)).send(reason).expect(403)).body.error.code,
      ).toBe('MAKER_CHECKER_VIOLATION');

      const suspended = await http().post(`/v1/admin/users/${target.id}/suspend`).set('Authorization', await bearer(superAdmin)).send(reason).expect(200);
      expect(suspended.body.data.status).toBe('SUSPENDED');
      expect(authAdmin.calls).toContainEqual({ op: 'ban', userId: target.id });
      expect((await http().get('/v1/me').set('Authorization', await bearer(target, { aal: 'aal1' })).expect(403)).body.error.code).toBe('ACCOUNT_SUSPENDED');
      expect(await db.outboxEvent.count({ where: { aggregateId: target.id, eventType: 'user.suspended' } })).toBe(1);
      expect((await http().post(`/v1/admin/users/${target.id}/suspend`).set('Authorization', await bearer(superAdmin)).send(reason).expect(409)).body.error.code).toBe(
        'INVALID_STATE_TRANSITION',
      );

      await http().post(`/v1/admin/users/${target.id}/reactivate`).set('Authorization', await bearer(superAdmin)).send({ reason: 'Appeal upheld after review' }).expect(200);
      expect(authAdmin.calls).toContainEqual({ op: 'unban', userId: target.id });
      await http().get('/v1/me').set('Authorization', await bearer(target, { aal: 'aal1' })).expect(200);

      const history = await http().get(`/v1/admin/users/${target.id}`).set('Authorization', await bearer(superAdmin)).expect(200);
      expect(history.body.data.history.map((entry: { action: string }) => entry.action)).toEqual(['admin.user.reactivated', 'admin.user.suspended']);
      expect(history.body.data.history[1]).toMatchObject({ reason: reason.reason, actorLabel: superAdmin.email });
    });
  });

  describe('staff management (maker-checker for SUPER_ADMIN)', () => {
    it('grants ordinary roles at once, only to staff-domain accounts, never to yourself', async () => {
      const superAdmin = await staff(['SUPER_ADMIN'], 'Super Two');
      const colleague = await createUser({ email: `new.colleague.${randomUUID().slice(0, 6)}@${STAFF_DOMAIN}` });
      const gmail = await createUser({ email: `someone.${randomUUID().slice(0, 6)}@gmail.com` });
      const auth = await bearer(superAdmin);

      const granted = await http().post('/v1/admin/staff/grants').set('Authorization', auth).send({ email: colleague.email, role: 'FINANCE', reason: 'Joins the finance desk this week' }).expect(201);
      expect(granted.body.data).toMatchObject({ outcome: 'GRANTED', userId: colleague.id, assignment: { role: 'FINANCE', grantedById: superAdmin.id, grantedByLabel: superAdmin.email } });
      expect((await http().get('/v1/admin/session').set('Authorization', await bearer(colleague)).expect(200)).body.data.roles).toEqual(['FINANCE']);

      expect(
        (await http().post('/v1/admin/staff/grants').set('Authorization', auth).send({ userId: colleague.id, role: 'FINANCE', reason: 'Duplicate grant attempt' }).expect(409)).body.error.code,
      ).toBe('CONFLICT');
      expect(
        (await http().post('/v1/admin/staff/grants').set('Authorization', auth).send({ userId: gmail.id, role: 'SUPPORT', reason: 'Not a Workspace account' }).expect(422)).body.error.code,
      ).toBe('SEMANTIC_VALIDATION_ERROR');
      expect(
        (await http().post('/v1/admin/staff/grants').set('Authorization', auth).send({ userId: superAdmin.id, role: 'FINANCE', reason: 'Self-grant attempt here' }).expect(403)).body.error
          .code,
      ).toBe('MAKER_CHECKER_VIOLATION');
      const stale = await http()
        .post('/v1/admin/staff/grants')
        .set('Authorization', await bearer(superAdmin, { totpSecondsAgo: 400 }))
        .send({ userId: colleague.id, role: 'SUPPORT', reason: 'Needs a fresh TOTP check' })
        .expect(401);
      expect(stale.body.error).toMatchObject({ code: 'STEP_UP_REQUIRED', details: { action: 'MANAGE_STAFF' } });

      const list = await http().get('/v1/admin/staff').set('Authorization', auth).expect(200);
      expect(list.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ userId: colleague.id, onStaffDomain: true, roles: [expect.objectContaining({ role: 'FINANCE' })] })]));
    });

    it('needs a second SUPER_ADMIN to approve a SUPER_ADMIN grant', async () => {
      const maker = await staff(['SUPER_ADMIN'], 'Maker Admin');
      const checker = await staff(['SUPER_ADMIN'], 'Checker Admin');
      const candidate = await staff(['SUPPORT'], 'Candidate');

      const requested = await http()
        .post('/v1/admin/staff/grants')
        .set('Authorization', await bearer(maker))
        .send({ userId: candidate.id, role: 'SUPER_ADMIN', reason: 'Second on-call super admin for the pilot' })
        .expect(202);
      expect(requested.body.data).toMatchObject({
        outcome: 'PENDING_APPROVAL',
        request: { kind: 'PLATFORM_ROLE_GRANT', status: 'PENDING', role: 'SUPER_ADMIN', targetUserId: candidate.id, requestedById: maker.id, requestedByLabel: maker.email },
      });
      const approvalId = requested.body.data.request.id as string;
      expect(await db.platformRoleAssignment.count({ where: { userId: candidate.id, role: 'SUPER_ADMIN' } })).toBe(0);

      expect(
        (await http().post('/v1/admin/staff/grants').set('Authorization', await bearer(checker)).send({ userId: candidate.id, role: 'SUPER_ADMIN', reason: 'A duplicate request here' }).expect(409))
          .body.error.code,
      ).toBe('CONFLICT');

      const self = await http().post(`/v1/admin/staff/grant-requests/${approvalId}/approve`).set('Authorization', await bearer(maker)).send({ reason: 'Approving my own request' }).expect(403);
      expect(self.body.error.code).toBe('MAKER_CHECKER_VIOLATION');

      const pending = await http().get('/v1/admin/staff/grant-requests').query({ status: 'PENDING' }).set('Authorization', await bearer(checker)).expect(200);
      expect(pending.body.data.map((item: { id: string }) => item.id)).toContain(approvalId);

      const approved = await http().post(`/v1/admin/staff/grant-requests/${approvalId}/approve`).set('Authorization', await bearer(checker)).send({ reason: 'Confirmed with the founder today' }).expect(200);
      expect(approved.body.data).toMatchObject({ status: 'APPROVED', decidedById: checker.id, decidedByLabel: checker.email, decisionReason: 'Confirmed with the founder today' });
      expect(await db.platformRoleAssignment.findFirst({ where: { userId: candidate.id, role: 'SUPER_ADMIN', revokedAt: null } })).toMatchObject({ grantedById: checker.id });
      expect([...(await http().get('/v1/admin/session').set('Authorization', await bearer(candidate)).expect(200)).body.data.roles].sort()).toEqual(['SUPER_ADMIN', 'SUPPORT']);

      const again = await http().post(`/v1/admin/staff/grant-requests/${approvalId}/approve`).set('Authorization', await bearer(checker)).send({ reason: 'Approving it twice now' }).expect(409);
      expect(again.body.error.code).toBe('INVALID_STATE_TRANSITION');

      const trail = await http().get('/v1/admin/audit-logs/trail').query({ resourceType: 'StaffApprovalRequest', resourceId: approvalId }).set('Authorization', await bearer(checker)).expect(200);
      expect(trail.body.data.map((entry: { action: string }) => entry.action)).toEqual(['admin.approval.approved', 'admin.approval.requested']);
    });

    it("records the requester's own rejection as CANCELLED and another's as REJECTED", async () => {
      const maker = await staff(['SUPER_ADMIN'], 'Maker Three');
      const other = await staff(['SUPER_ADMIN'], 'Other Three');
      const first = await staff(['FINANCE'], 'First Candidate');
      const second = await staff(['FINANCE'], 'Second Candidate');
      const open = async (target: TestUser) =>
        (await http().post('/v1/admin/staff/grants').set('Authorization', await bearer(maker)).send({ userId: target.id, role: 'SUPER_ADMIN', reason: 'Request for rejection tests' }).expect(202))
          .body.data.request.id as string;

      const cancelled = await http().post(`/v1/admin/staff/grant-requests/${await open(first)}/reject`).set('Authorization', await bearer(maker)).send({ reason: 'Raised by mistake, withdrawing' }).expect(200);
      expect(cancelled.body.data).toMatchObject({ status: 'CANCELLED', decidedById: maker.id, decidedByLabel: maker.email });
      const rejected = await http().post(`/v1/admin/staff/grant-requests/${await open(second)}/reject`).set('Authorization', await bearer(other)).send({ reason: 'Not needed for the pilot' }).expect(200);
      expect(rejected.body.data).toMatchObject({ status: 'REJECTED', decidedById: other.id });
      expect((await http().post(`/v1/admin/staff/grant-requests/${rejected.body.data.id}/reject`).set('Authorization', await bearer(other)).send({ reason: 'Rejecting this one twice' }).expect(409)).body.error.code).toBe(
        'INVALID_STATE_TRANSITION',
      );
      // The slot is free again once the earlier request is decided.
      await open(first);
    });

    it('revokes roles, never your own, and validates the role', async () => {
      await db.platformRoleAssignment.updateMany({ where: { role: 'SUPER_ADMIN', revokedAt: null }, data: { revokedAt: new Date() } });
      const onlySuper = await staff(['SUPER_ADMIN'], 'Only Super');
      const finance = await staff(['FINANCE'], 'Finance Person');
      const auth = await bearer(onlySuper);

      expect((await http().post(`/v1/admin/staff/${onlySuper.id}/roles/SUPER_ADMIN/revoke`).set('Authorization', auth).send({ reason: 'Trying to revoke my own role' }).expect(403)).body.error.code).toBe(
        'MAKER_CHECKER_VIOLATION',
      );
      const revoked = await http().post(`/v1/admin/staff/${finance.id}/roles/FINANCE/revoke`).set('Authorization', auth).send({ reason: 'Left the finance desk today' }).expect(200);
      expect(revoked.body.data).toMatchObject({ userId: finance.id, role: 'FINANCE' });
      expect((await http().get('/v1/admin/session').set('Authorization', await bearer(finance)).expect(403)).body.error.code).toBe('STAFF_ONLY');
      await http().post(`/v1/admin/staff/${finance.id}/roles/FINANCE/revoke`).set('Authorization', auth).send({ reason: 'Revoking a missing role' }).expect(404);
      expect((await http().post(`/v1/admin/staff/${finance.id}/roles/OWNER/revoke`).set('Authorization', auth).send({ reason: 'Not a platform role at all' }).expect(400)).body.error.code).toBe(
        'VALIDATION_ERROR',
      );

      const deputy = await staff(['SUPER_ADMIN'], 'Deputy Super');
      expect(
        (await http().post(`/v1/admin/staff/${onlySuper.id}/roles/SUPER_ADMIN/revoke`).set('Authorization', await bearer(deputy)).send({ reason: 'Rotation of super admins' }).expect(200)).body.data
          .role,
      ).toBe('SUPER_ADMIN');
      expect(
        (await http().post(`/v1/admin/staff/${deputy.id}/roles/SUPER_ADMIN/revoke`).set('Authorization', await bearer(deputy)).send({ reason: 'Self revoke is refused' }).expect(403)).body.error.code,
      ).toBe('MAKER_CHECKER_VIOLATION');
    });
  });

  describe('support-assisted recovery (maker-checker)', () => {
    const evidence = { preorderNumberMatched: true, paymentUtrLast6Matched: true, deliveryPincodeMatched: true, notes: 'Ticket HL-GR-26-000123' };

    it('SUPPORT requests, a different SUPER_ADMIN re-enters the contact and approves', async () => {
      const support = await staff(['SUPPORT'], 'Support Maker');
      const support2 = await staff(['SUPPORT'], 'Support Two');
      const superAdmin = await staff(['SUPER_ADMIN'], 'Recovery Checker');
      const buyer = await createUser();
      const newPhone = randomPhone();

      const missingEvidence = await http()
        .post(`/v1/admin/users/${buyer.id}/recovery-requests`)
        .set('Authorization', await bearer(support))
        .send({ contactType: 'phone', newContact: newPhone, evidence: { ...evidence, deliveryPincodeMatched: false }, reason: 'Buyer lost their SIM card' })
        .expect(400);
      expect(missingEvidence.body.error.code).toBe('VALIDATION_ERROR');

      const created = await http()
        .post(`/v1/admin/users/${buyer.id}/recovery-requests`)
        .set('Authorization', await bearer(support))
        .send({ contactType: 'phone', newContact: newPhone, evidence, reason: 'Buyer lost their SIM card' })
        .expect(201);
      expect(created.body.data).toMatchObject({ kind: 'ACCOUNT_RECOVERY', status: 'PENDING', contactType: 'phone', newContactMasked: `+91 ••••••${newPhone.slice(-4)}`, requestedById: support.id });
      expect(JSON.stringify(created.body)).not.toContain(newPhone);
      const row = await db.staffApprovalRequest.findUniqueOrThrow({ where: { id: created.body.data.id } });
      expect(JSON.stringify(row.payload)).not.toContain(newPhone);
      const approvalId = created.body.data.id as string;
      expect((await http().post(`/v1/admin/recovery-requests/${approvalId}/approve`).set('Authorization', await bearer(support)).send({ confirmNewContact: newPhone, reason: 'Approving my own request' }).expect(403)).body.error.code).toBe(
        'MAKER_CHECKER_VIOLATION',
      );
      expect((await http().post(`/v1/admin/recovery-requests/${approvalId}/approve`).set('Authorization', await bearer(support2)).send({ confirmNewContact: newPhone, reason: 'Support cannot approve this' }).expect(403)).body.error.code).toBe(
        'PERMISSION_DENIED',
      );
      expect(
        (await http().post(`/v1/admin/recovery-requests/${approvalId}/approve`).set('Authorization', await bearer(superAdmin)).send({ confirmNewContact: randomPhone(), reason: 'Mismatched contact entered' }).expect(422)).body.error.code,
      ).toBe('SEMANTIC_VALIDATION_ERROR');

      const approved = await http().post(`/v1/admin/recovery-requests/${approvalId}/approve`).set('Authorization', await bearer(superAdmin)).send({ confirmNewContact: newPhone, reason: 'Evidence checked on a call-back' }).expect(200);
      expect(approved.body.data).toMatchObject({ status: 'APPROVED', decidedById: superAdmin.id });
      expect(await db.user.findUniqueOrThrow({ where: { id: buyer.id } })).toMatchObject({ phoneE164: newPhone });
      expect(authAdmin.calls).toEqual([
        { op: 'replaceContact', userId: buyer.id, contactType: 'phone' },
        { op: 'revokeAllSessions', userId: buyer.id },
      ]);
      expect(await db.outboxEvent.count({ where: { aggregateId: buyer.id, eventType: 'user.contact_changed' } })).toBe(1);
      expect(await db.auditLog.findFirstOrThrow({ where: { action: 'admin.user.recovered', resourceId: buyer.id } })).toMatchObject({ actorId: superAdmin.id, reason: 'Evidence checked on a call-back' });

      const listed = await http().get('/v1/admin/recovery-requests').query({ status: 'APPROVED' }).set('Authorization', await bearer(support)).expect(200);
      expect(listed.body.data.map((item: { id: string }) => item.id)).toContain(approvalId);
    });

    it('rolls the approval back when Supabase refuses the contact change', async () => {
      const support = await staff(['SUPPORT'], 'Support Rollback');
      const superAdmin = await staff(['SUPER_ADMIN'], 'Checker Rollback');
      const buyer = await createUser();
      const newPhone = randomPhone();
      const created = await http()
        .post(`/v1/admin/users/${buyer.id}/recovery-requests`)
        .set('Authorization', await bearer(support))
        .send({ contactType: 'phone', newContact: newPhone, evidence, reason: 'Buyer changed their number' })
        .expect(201);

      authAdmin.failNext = new Error('GoTrue unavailable');
      const failed = await http()
        .post(`/v1/admin/recovery-requests/${created.body.data.id}/approve`)
        .set('Authorization', await bearer(superAdmin))
        .send({ confirmNewContact: newPhone, reason: 'Evidence checked on a call-back' })
        .expect(502);
      expect(failed.body.error.code).toBe('UPSTREAM_ERROR');
      expect(await db.user.findUniqueOrThrow({ where: { id: buyer.id } })).toMatchObject({ phoneE164: buyer.phone });
      expect(await db.staffApprovalRequest.findUniqueOrThrow({ where: { id: created.body.data.id } })).toMatchObject({ status: 'PENDING', decidedAt: null });
    });

    it('refuses contacts linked to another account, staff targets and duplicate pending requests', async () => {
      const support = await staff(['SUPPORT'], 'Support Checks');
      const buyer = await createUser();
      const other = await createUser();
      const colleague = await staff(['FINANCE'], 'Finance Colleague');
      const auth = await bearer(support);
      const send = (userId: string, newContact: string) =>
        http().post(`/v1/admin/users/${userId}/recovery-requests`).set('Authorization', auth).send({ contactType: 'phone', newContact, evidence, reason: 'Buyer lost access to phone' });

      expect((await send(buyer.id, other.phone).expect(409)).body.error.code).toBe('CONTACT_ALREADY_LINKED');
      expect((await send(colleague.id, randomPhone()).expect(422)).body.error.code).toBe('SEMANTIC_VALIDATION_ERROR');
      expect((await send(support.id, randomPhone()).expect(403)).body.error.code).toBe('MAKER_CHECKER_VIOLATION');
      expect((await send(buyer.id, buyer.phone).expect(409)).body.error.code).toBe('CONFLICT');
      await send(buyer.id, randomPhone()).expect(201);
      expect((await send(buyer.id, randomPhone()).expect(409)).body.error.code).toBe('CONFLICT');
    });
  });

  describe('lost-authenticator reset (maker-checker)', () => {
    const mfaEvidence = { identityConfirmed: true, method: 'VIDEO_CALL', notes: 'Workspace account confirmed on a call' };
    const requestReset = async (actor: TestUser, targetId: string, reason = 'Staff member lost their authenticator') =>
      http().post(`/v1/admin/users/${targetId}/mfa-reset-requests`).set('Authorization', await bearer(actor)).send({ evidence: mfaEvidence, reason });

    it('resets a staff authenticator only with a SUPER_ADMIN requester and a second SUPER_ADMIN approver', async () => {
      const support = await staff(['SUPPORT'], 'Support No Staff Reset');
      const maker = await staff(['SUPER_ADMIN'], 'Reset Maker');
      const checker = await staff(['SUPER_ADMIN'], 'Reset Checker');
      const target = await staff(['MODERATOR'], 'Lost Phone Moderator');

      const denied = await (await requestReset(support, target.id)).body;
      expect(denied.error).toMatchObject({ code: 'PERMISSION_DENIED', details: { required: ['admin.staff:manage'] } });
      expect((await requestReset(target, target.id)).status).toBe(403);
      const stale = await http()
        .post(`/v1/admin/users/${target.id}/mfa-reset-requests`)
        .set('Authorization', await bearer(maker, { totpSecondsAgo: 900 }))
        .send({ evidence: mfaEvidence, reason: 'Staff member lost their authenticator' })
        .expect(401);
      expect(stale.body.error.code).toBe('STEP_UP_REQUIRED');
      expect((await http().post(`/v1/admin/users/${target.id}/mfa-reset-requests`).set('Authorization', await bearer(maker)).send({ evidence: { ...mfaEvidence, identityConfirmed: false }, reason: 'Missing identity check' }).expect(400)).body.error.code).toBe('VALIDATION_ERROR');

      const created = await requestReset(maker, target.id);
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({ kind: 'ACCOUNT_RECOVERY', recoveryType: 'MFA_RESET', status: 'PENDING', contactType: null, evidence: mfaEvidence, requestedById: maker.id });
      expect((await requestReset(checker, target.id)).status).toBe(409);
      const approvalId = created.body.data.id as string;

      expect((await http().post(`/v1/admin/recovery-requests/${approvalId}/approve`).set('Authorization', await bearer(maker)).send({ reason: 'Approving my own reset' }).expect(403)).body.error.code).toBe('MAKER_CHECKER_VIOLATION');
      expect((await http().post(`/v1/admin/recovery-requests/${approvalId}/approve`).set('Authorization', await bearer(target)).send({ reason: 'Approving my own reset' }).expect(403)).body.error.code).toBe('PERMISSION_DENIED');

      const approved = await http().post(`/v1/admin/recovery-requests/${approvalId}/approve`).set('Authorization', await bearer(checker)).send({ reason: 'Identity confirmed on a video call' }).expect(200);
      expect(approved.body.data).toMatchObject({ status: 'APPROVED', recoveryType: 'MFA_RESET', decidedById: checker.id, decidedByLabel: checker.email });
      expect(authAdmin.calls).toEqual([
        { op: 'deleteMfaFactors', userId: target.id },
        { op: 'revokeAllSessions', userId: target.id },
      ]);
      expect(await db.outboxEvent.count({ where: { aggregateId: target.id, eventType: 'user.mfa_removed' } })).toBe(1);
      expect(await db.auditLog.findFirstOrThrow({ where: { action: 'admin.user.mfa_reset', resourceId: target.id } })).toMatchObject({
        actorId: checker.id,
        reason: 'Identity confirmed on a video call',
        metadata: expect.objectContaining({ approvalRequestId: approvalId, requestedById: maker.id, factorsRemoved: 1 }),
      });
    });

    it('lets SUPPORT request a buyer reset, rolls back when Supabase refuses, and still needs the contact for contact changes', async () => {
      const support = await staff(['SUPPORT'], 'Support Buyer Reset');
      const checker = await staff(['SUPER_ADMIN'], 'Buyer Reset Checker');
      const buyer = await createUser();
      const created = await requestReset(support, buyer.id, 'Buyer lost the authenticator app');
      expect(created.status).toBe(201);

      authAdmin.failNext = new Error('GoTrue unavailable');
      expect((await http().post(`/v1/admin/recovery-requests/${created.body.data.id}/approve`).set('Authorization', await bearer(checker)).send({ reason: 'Identity confirmed on a call-back' }).expect(502)).body.error.code).toBe('UPSTREAM_ERROR');
      expect(await db.staffApprovalRequest.findUniqueOrThrow({ where: { id: created.body.data.id } })).toMatchObject({ status: 'PENDING', decidedAt: null });
      expect(await db.outboxEvent.count({ where: { aggregateId: buyer.id, eventType: 'user.mfa_removed' } })).toBe(0);

      await http().post(`/v1/admin/recovery-requests/${created.body.data.id}/approve`).set('Authorization', await bearer(checker)).send({ reason: 'Identity confirmed on a call-back' }).expect(200);

      const other = await createUser();
      const contactChange = await http()
        .post(`/v1/admin/users/${other.id}/recovery-requests`)
        .set('Authorization', await bearer(support))
        .send({ contactType: 'phone', newContact: randomPhone(), evidence: { preorderNumberMatched: true, paymentUtrLast6Matched: true, deliveryPincodeMatched: true }, reason: 'Buyer lost their SIM card' })
        .expect(201);
      expect(contactChange.body.data.recoveryType).toBe('CONTACT_CHANGE');
      const missing = await http().post(`/v1/admin/recovery-requests/${contactChange.body.data.id}/approve`).set('Authorization', await bearer(checker)).send({ reason: 'Forgot to re-enter the contact' }).expect(422);
      expect(missing.body.error).toMatchObject({ code: 'SEMANTIC_VALIDATION_ERROR', details: { field: 'confirmNewContact' } });
    });
  });

  describe('audit log', () => {
    it('is SUPER_ADMIN-only for the full log; trails follow the resource permission', async () => {
      const superAdmin = await staff(['SUPER_ADMIN'], 'Auditor');
      const support = await staff(['SUPPORT'], 'Support Reader');
      const moderator = await staff(['MODERATOR'], 'Moderator Reader');
      const target = await createUser();
      await http().post(`/v1/admin/users/${target.id}/pii-reveal`).set('Authorization', await bearer(support)).send({ reason: 'Confirming delivery details' }).expect(200);

      const log = await http().get('/v1/admin/audit-logs').query({ action: 'admin.user.pii_revealed', resourceId: target.id }).set('Authorization', await bearer(superAdmin)).expect(200);
      expect(log.body.data).toEqual([
        expect.objectContaining({ action: 'admin.user.pii_revealed', subjectType: 'User', subjectId: target.id, actorUserId: support.id, actorLabel: support.email, reason: 'Confirming delivery details' }),
      ]);
      expect(log.body.page).toMatchObject({ hasMore: false });
      expect((await http().get('/v1/admin/audit-logs').set('Authorization', await bearer(support)).expect(403)).body.error.code).toBe('PERMISSION_DENIED');

      const trail = await http().get('/v1/admin/audit-logs/trail').query({ resourceType: 'User', resourceId: target.id }).set('Authorization', await bearer(support)).expect(200);
      expect(trail.body.data.map((entry: { action: string }) => entry.action)).toEqual(['admin.user.pii_revealed']);
      expect((await http().get('/v1/admin/audit-logs/trail').query({ resourceType: 'Refund', resourceId: randomUUID() }).set('Authorization', await bearer(moderator)).expect(403)).body.error.code).toBe(
        'PERMISSION_DENIED',
      );
      expect((await http().get('/v1/admin/audit-logs/trail').query({ resourceType: 'Nope', resourceId: 'x' }).set('Authorization', await bearer(support)).expect(400)).body.error.code).toBe(
        'VALIDATION_ERROR',
      );
    });

    it('audits every admin call', async () => {
      const support = await staff(['SUPPORT'], 'Audited Support');
      const before = await db.auditLog.count({ where: { actorId: support.id } });
      await http().get('/v1/admin/users').set('Authorization', await bearer(support)).expect(200);
      await http().get('/v1/admin/recovery-requests').set('Authorization', await bearer(support)).expect(200);
      expect(await db.auditLog.count({ where: { actorId: support.id } })).toBe(before + 2);
    });
  });
});
