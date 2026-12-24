import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';
import { PrismaClient } from '@hunchlabs/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { type DevKeyPair, type DevTokenClaims, generateDevKeyPair, mintDevToken, writeDevKeys } from '../../scripts/dev-auth';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { loadApiEnv } from '../../src/config/api-config.module';
import { ReferralService } from '../../src/modules/growth/services/referral.service';
import { parseWebhookSecrets, signStandardWebhook } from '../../src/modules/identity/sms/standard-webhooks';

const TERMS = DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService;
const PRIVACY = DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice;
const HOOK_SECRET = `v1,whsec_${Buffer.from('integration-test-send-sms-hook-secret-01').toString('base64')}`;
const INVITES_PER_DAY = 6;

type Role = 'OWNER' | 'ADMIN' | 'MANAGER' | 'OPERATIONS' | 'VIEWER';
type TestUser = { id: string; email: string; phone: string; token: (claims?: Partial<DevTokenClaims>) => Promise<string> };

const randomDigits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');

describe('team, invitations, account and Send SMS hook (integration)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let keys: DevKeyPair;
  let keysDir: string;
  const http = () => request(app.getHttpServer());

  async function user(options: { emailVerified?: boolean; withEmail?: boolean } = {}): Promise<TestUser> {
    const id = randomUUID();
    const email = `member-${id.slice(0, 8)}@example.test`;
    const phone = `+9198${randomDigits(8)}`;
    const withEmail = options.withEmail ?? true;
    const emailVerified = options.emailVerified ?? true;
    await db.user.create({
      data: {
        id,
        authSubjectId: id,
        phoneE164: phone,
        phoneVerifiedAt: new Date(),
        emailNormalized: withEmail ? email : null,
        emailVerifiedAt: withEmail && emailVerified ? new Date() : null,
        name: `Member ${id.slice(0, 4)}`,
        ageConfirmedAt: new Date(),
        consentRecords: {
          create: [
            { subjectType: 'USER', subjectId: id, purpose: 'terms_of_service', action: 'GRANTED', noticeVersion: TERMS, surface: 'test' },
            { subjectType: 'USER', subjectId: id, purpose: 'privacy_notice', action: 'GRANTED', noticeVersion: PRIVACY, surface: 'test' },
          ],
        },
      },
    });
    return {
      id,
      email,
      phone,
      token: (claims = {}) =>
        mintDevToken(keys.privateJwk, {
          sub: id,
          phone,
          phoneVerified: true,
          ...(withEmail ? { email, emailVerified } : {}),
          ...claims,
        }),
    };
  }

  async function organisation(members: Array<{ user: TestUser; role: Role }>) {
    const org = await db.organisation.create({
      data: { displayName: 'Kora Foods Lab', slug: `kora-${randomUUID().slice(0, 8)}`, createdById: members[0]!.user.id },
    });
    const ids: Record<string, string> = {};
    for (const member of members) {
      const row = await db.membership.create({ data: { organisationId: org.id, userId: member.user.id, role: member.role, joinedAt: new Date() } });
      ids[member.user.id] = row.id;
    }
    return { id: org.id, slug: org.slug, membershipOf: (u: TestUser) => ids[u.id]! };
  }

  const tokenFrom = (devAcceptUrl: string) => new URL(devAcceptUrl).searchParams.get('token')!;
  const stepUp = { aal: 'aal2' as const, mfaEnrolled: true, totpSecondsAgo: 5 };

  beforeAll(async () => {
    keysDir = mkdtempSync(join(tmpdir(), 'hl-api-team-'));
    keys = await generateDevKeyPair('team-test-key');
    const { jwksFile } = writeDevKeys(keysDir, keys);
    const env = loadApiEnv({
      NODE_ENV: 'test',
      APP_ENV: 'ci',
      DATABASE_URL: process.env.DATABASE_URL,
      ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key',
      AUTH_DEV_JWKS_FILE: jwksFile,
      ALLOWED_ORIGINS: 'http://localhost:3000',
      REDIS_URL: 'redis://127.0.0.1:1',
      GIT_SHA: 'abc1234',
      SEND_SMS_HOOK_SECRET: HOOK_SECRET,
      SMS_PROVIDER: 'mock',
      SMS_OTP_DAILY_BUDGET: '1000000',
      INVITATIONS_PER_ORG_PER_DAY: String(INVITES_PER_DAY),
      APP_BASE_URL: 'http://localhost:3000',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forEnv(env)] }).compile();
    app = moduleRef.createNestApplication({ logger: ['error'], rawBody: true });
    configureApp(app, env);
    await app.init();
    db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL! });
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    rmSync(keysDir, { recursive: true, force: true });
  });

  describe('Send SMS hook', () => {
    const [secret] = parseWebhookSecrets(HOOK_SECRET) as [Buffer];
    function deliver(phoneDigits: string, options: { id?: string; otp?: string; signature?: string; userId?: string } = {}) {
      const body = JSON.stringify({ user: { id: options.userId ?? randomUUID(), phone: phoneDigits }, sms: { otp: options.otp ?? '482913' } });
      const id = options.id ?? `msg_${randomUUID()}`;
      const timestamp = Math.floor(Date.now() / 1000);
      return http()
        .post('/v1/internal/auth-hooks/send-sms')
        .set('content-type', 'application/json')
        .set('webhook-id', id)
        .set('webhook-timestamp', String(timestamp))
        .set('webhook-signature', options.signature ?? signStandardWebhook(secret, id, timestamp, body))
        .send(body);
    }

    it('sends through the mock provider, answers {} and exposes the code to local tooling only', async () => {
      const digits = `9198${randomDigits(8)}`;
      const response = await deliver(digits, { otp: '771204' }).expect(200);
      expect(response.body).toEqual({});
      expect(response.headers['content-type']).toMatch(/application\/json/);
      const dev = await http().get('/v1/internal/dev/sms').query({ phone: `+${digits}` }).expect(200);
      expect(dev.body.data).toMatchObject({ phone: `+${digits}`, otp: '771204' });
    });

    it('rejects bad signatures with 401 and non-Indian numbers with a hook error', async () => {
      await deliver(`9198${randomDigits(8)}`, { signature: 'v1,AAAA' }).expect(401);
      const foreign = await deliver('14155550100').expect(200);
      expect(foreign.body.error).toMatchObject({ http_code: 400 });
    });

    it('deduplicates on webhook-id and caps a number at 5 codes per hour', async () => {
      const digits = `9197${randomDigits(8)}`;
      const id = `msg_${randomUUID()}`;
      const userId = randomUUID();
      // Supabase retries a delivery with the same webhook-id and payload.
      await deliver(digits, { id, userId }).expect(200);
      await deliver(digits, { id, userId }).expect(200);
      for (let i = 0; i < 4; i += 1) expect((await deliver(digits).expect(200)).body).toEqual({});
      const capped = await deliver(digits).expect(200);
      expect(capped.body.error).toMatchObject({ http_code: 429 });
      const rows = await db.idempotencyRecord.count({ where: { operation: 'auth.send_sms_hook', key: id } });
      expect(rows).toBe(1);
    });
  });

  describe('invitations', () => {
    it('lets an OWNER invite an ADMIN but not an ADMIN invite an ADMIN', async () => {
      const owner = await user();
      const admin = await user();
      const org = await organisation([
        { user: owner, role: 'OWNER' },
        { user: admin, role: 'ADMIN' },
      ]);
      const created = await http()
        .post(`/v1/organisations/${org.id}/invitations`)
        .set('Authorization', `Bearer ${await owner.token()}`)
        .send({ email: `New.Admin-${randomUUID().slice(0, 6)}@Example.test`, role: 'ADMIN' })
        .expect(201);
      expect(created.body.data.invitation).toMatchObject({ role: 'ADMIN', status: 'PENDING', sendCount: 1, manageable: true });
      expect(created.body.data.invitation.email).toMatch(/^new\.admin-/);
      expect(created.body.data.devAcceptUrl).toMatch(/^http:\/\/localhost:3000\/auth\/invite\?token=/);

      const denied = await http()
        .post(`/v1/organisations/${org.id}/invitations`)
        .set('Authorization', `Bearer ${await admin.token()}`)
        .send({ email: 'another-admin@example.test', role: 'ADMIN' })
        .expect(403);
      expect(denied.body.error.code).toBe('PERMISSION_DENIED');

      await http()
        .post(`/v1/organisations/${org.id}/invitations`)
        .set('Authorization', `Bearer ${await admin.token()}`)
        .send({ email: 'ops@example.test', role: 'OPERATIONS' })
        .expect(201);
      await http()
        .post(`/v1/organisations/${org.id}/invitations`)
        .set('Authorization', `Bearer ${await owner.token()}`)
        .send({ email: 'x@example.test', role: 'OWNER' })
        .expect(400);

      const events = await db.outboxEvent.findMany({ where: { eventType: 'invitation.created', payload: { path: ['organisationId'], equals: org.id } } });
      expect(events).toHaveLength(2);
      expect(JSON.stringify(events.map((event) => event.payload))).not.toMatch(/@|token/i);
    });

    it('runs preview → mismatch → accept, and is idempotent for the same user', async () => {
      const owner = await user();
      const invitee = await user();
      const stranger = await user();
      const org = await organisation([{ user: owner, role: 'OWNER' }]);
      const created = await http()
        .post(`/v1/organisations/${org.id}/invitations`)
        .set('Authorization', `Bearer ${await owner.token()}`)
        .send({ email: invitee.email, role: 'MANAGER' })
        .expect(201);
      const token = tokenFrom(created.body.data.devAcceptUrl);

      const preview = await http().get('/v1/invitations/preview').query({ token }).expect(200);
      expect(preview.body.data).toMatchObject({ organisationName: 'Kora Foods Lab', roleLabel: 'Batch manager', emailMasked: `m***@example.test` });
      expect(JSON.stringify(preview.body.data)).not.toContain(invitee.email);

      const mismatch = await http().post('/v1/invitations/accept').set('Authorization', `Bearer ${await stranger.token()}`).send({ token }).expect(403);
      expect(mismatch.body.error).toMatchObject({ code: 'INVITE_EMAIL_MISMATCH', details: { invitedEmailMasked: 'm***@example.test' } });

      const accepted = await http().post('/v1/invitations/accept').set('Authorization', `Bearer ${await invitee.token()}`).send({ token }).expect(200);
      expect(accepted.body.data).toMatchObject({ organisationId: org.id, organisationSlug: org.slug, role: 'MANAGER' });
      const membership = await db.membership.findUniqueOrThrow({ where: { organisationId_userId: { organisationId: org.id, userId: invitee.id } } });
      expect(membership).toMatchObject({ status: 'ACTIVE', role: 'MANAGER', invitedById: owner.id });
      const again = await http().post('/v1/invitations/accept').set('Authorization', `Bearer ${await invitee.token()}`).send({ token }).expect(200);
      expect(again.body.data.membershipId).toBe(membership.id);

      const used = await http().get('/v1/invitations/preview').query({ token }).expect(410);
      expect(used.body.error).toMatchObject({ code: 'INVITE_EXPIRED', details: { reason: 'accepted' } });
      const types = (await db.outboxEvent.findMany({ where: { aggregateId: { in: [accepted.body.data.membershipId, created.body.data.invitation.id] } } })).map(
        (event) => event.eventType,
      );
      expect(types).toEqual(expect.arrayContaining(['invitation.created', 'invitation.accepted', 'membership.created']));
    });

    it('requires a verified e-mail equal to the invited address', async () => {
      const owner = await user();
      const unverified = await user({ emailVerified: false });
      const phoneOnly = await user({ withEmail: false });
      const org = await organisation([{ user: owner, role: 'OWNER' }]);
      const created = await http()
        .post(`/v1/organisations/${org.id}/invitations`)
        .set('Authorization', `Bearer ${await owner.token()}`)
        .send({ email: unverified.email, role: 'VIEWER' })
        .expect(201);
      const token = tokenFrom(created.body.data.devAcceptUrl);
      const notVerified = await http().post('/v1/invitations/accept').set('Authorization', `Bearer ${await unverified.token()}`).send({ token }).expect(403);
      expect(notVerified.body.error.code).toBe('EMAIL_VERIFICATION_REQUIRED');
      const noEmail = await http().post('/v1/invitations/accept').set('Authorization', `Bearer ${await phoneOnly.token()}`).send({ token }).expect(403);
      expect(noEmail.body.error.code).toBe('EMAIL_VERIFICATION_REQUIRED');
    });

    it('allows one open invitation per address; resend rotates the link; revoke closes it', async () => {
      const owner = await user();
      const org = await organisation([{ user: owner, role: 'OWNER' }]);
      const auth = `Bearer ${await owner.token()}`;
      const email = `ops-${randomUUID().slice(0, 6)}@example.test`;
      const first = await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', auth).send({ email, role: 'OPERATIONS' }).expect(201);
      const duplicate = await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', auth).send({ email, role: 'VIEWER' }).expect(409);
      expect(duplicate.body.error.details).toMatchObject({ reason: 'pending_invitation', invitationId: first.body.data.invitation.id });

      const invitationId = first.body.data.invitation.id as string;
      const tooSoon = await http().post(`/v1/organisations/${org.id}/invitations/${invitationId}/resend`).set('Authorization', auth).expect(429);
      expect(tooSoon.body.error.code).toBe('RATE_LIMITED');
      await db.invitation.update({ where: { id: invitationId }, data: { lastSentAt: new Date(Date.now() - 120_000) } });
      const resent = await http().post(`/v1/organisations/${org.id}/invitations/${invitationId}/resend`).set('Authorization', auth).expect(200);
      expect(resent.body.data.invitation.sendCount).toBe(2);
      const oldToken = tokenFrom(first.body.data.devAcceptUrl);
      const newToken = tokenFrom(resent.body.data.devAcceptUrl);
      expect(newToken).not.toBe(oldToken);
      await http().get('/v1/invitations/preview').query({ token: oldToken }).expect(404);
      await http().get('/v1/invitations/preview').query({ token: newToken }).expect(200);

      const revoked = await http().delete(`/v1/organisations/${org.id}/invitations/${invitationId}`).set('Authorization', auth).expect(200);
      expect(revoked.body.data.status).toBe('REVOKED');
      const gone = await http().get('/v1/invitations/preview').query({ token: newToken }).expect(410);
      expect(gone.body.error.details.reason).toBe('revoked');
      await http().delete(`/v1/organisations/${org.id}/invitations/${invitationId}`).set('Authorization', auth).expect(200);
      await http().delete(`/v1/organisations/${org.id}/invitations/not-a-uuid`).set('Authorization', auth).expect(404);
    });

    it('treats expired invitations as closed and lets a new one replace them', async () => {
      const owner = await user();
      const org = await organisation([{ user: owner, role: 'OWNER' }]);
      const auth = `Bearer ${await owner.token()}`;
      const email = `late-${randomUUID().slice(0, 6)}@example.test`;
      const first = await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', auth).send({ email, role: 'VIEWER' }).expect(201);
      await db.invitation.update({ where: { id: first.body.data.invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      const expired = await http().get('/v1/invitations/preview').query({ token: tokenFrom(first.body.data.devAcceptUrl) }).expect(410);
      expect(expired.body.error.details.reason).toBe('expired');

      await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', auth).send({ email, role: 'VIEWER' }).expect(201);
      const list = await http().get(`/v1/organisations/${org.id}/invitations`).set('Authorization', auth).expect(200);
      expect(list.body.data.invitations.map((invitation: { status: string }) => invitation.status)).toEqual(['PENDING', 'EXPIRED']);
    });

    it('caps invitations per organisation per day', async () => {
      const owner = await user();
      const org = await organisation([{ user: owner, role: 'OWNER' }]);
      const auth = `Bearer ${await owner.token()}`;
      for (let i = 0; i < INVITES_PER_DAY; i += 1) {
        await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', auth).send({ email: `cap-${i}-${randomUUID().slice(0, 4)}@example.test`, role: 'VIEWER' }).expect(201);
      }
      const capped = await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', auth).send({ email: 'one-more@example.test', role: 'VIEWER' }).expect(429);
      expect(capped.body.error.code).toBe('RATE_LIMITED');
    });

    it('hides invitee addresses from roles without member:manage and 404s non-members', async () => {
      const owner = await user();
      const viewer = await user();
      const outsider = await user();
      const org = await organisation([
        { user: owner, role: 'OWNER' },
        { user: viewer, role: 'VIEWER' },
      ]);
      await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', `Bearer ${await owner.token()}`).send({ email: 'hidden@example.test', role: 'VIEWER' }).expect(201);
      const list = await http().get(`/v1/organisations/${org.id}/invitations`).set('Authorization', `Bearer ${await viewer.token()}`).expect(200);
      expect(list.body.data.invitations[0]).toMatchObject({ email: null, emailMasked: 'h***@example.test', manageable: false });
      await http().get(`/v1/organisations/${org.id}/invitations`).set('Authorization', `Bearer ${await outsider.token()}`).expect(404);
      await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', `Bearer ${await viewer.token()}`).send({ email: 'v@example.test', role: 'VIEWER' }).expect(403);
    });
  });

  describe('members and ownership', () => {
    it('lists members with what the viewer may do', async () => {
      const owner = await user();
      const admin = await user();
      const viewer = await user();
      const org = await organisation([
        { user: owner, role: 'OWNER' },
        { user: admin, role: 'ADMIN' },
        { user: viewer, role: 'VIEWER' },
      ]);
      const list = await http().get(`/v1/organisations/${org.id}/members`).set('Authorization', `Bearer ${await admin.token()}`).expect(200);
      expect(list.body.data.viewer).toMatchObject({ role: 'ADMIN', canManageMembers: true, assignableRoles: ['MANAGER', 'OPERATIONS', 'VIEWER'], canTransferOwnership: false });
      expect(list.body.data.members.map((member: { role: string; manageable: boolean; isCurrentUser: boolean }) => [member.role, member.manageable, member.isCurrentUser])).toEqual([
        ['OWNER', false, false],
        ['ADMIN', false, true],
        ['VIEWER', true, false],
      ]);
      expect(JSON.stringify(list.body.data)).not.toContain(viewer.email);
    });

    it('enforces role-change scope', async () => {
      const owner = await user();
      const admin = await user();
      const otherAdmin = await user();
      const viewer = await user();
      const org = await organisation([
        { user: owner, role: 'OWNER' },
        { user: admin, role: 'ADMIN' },
        { user: otherAdmin, role: 'ADMIN' },
        { user: viewer, role: 'VIEWER' },
      ]);
      const adminAuth = `Bearer ${await admin.token()}`;
      const promoted = await http().patch(`/v1/organisations/${org.id}/members/${org.membershipOf(viewer)}`).set('Authorization', adminAuth).send({ role: 'MANAGER' }).expect(200);
      expect(promoted.body.data).toMatchObject({ role: 'MANAGER', roleLabel: 'Batch manager' });
      await http().patch(`/v1/organisations/${org.id}/members/${org.membershipOf(viewer)}`).set('Authorization', adminAuth).send({ role: 'ADMIN' }).expect(403);
      await http().patch(`/v1/organisations/${org.id}/members/${org.membershipOf(otherAdmin)}`).set('Authorization', adminAuth).send({ role: 'VIEWER' }).expect(403);
      const self = await http().patch(`/v1/organisations/${org.id}/members/${org.membershipOf(admin)}`).set('Authorization', adminAuth).send({ role: 'VIEWER' }).expect(409);
      expect(self.body.error.details.reason).toBe('own_role');
      await http().patch(`/v1/organisations/${org.id}/members/${org.membershipOf(viewer)}`).set('Authorization', `Bearer ${await owner.token()}`).send({ role: 'ADMIN' }).expect(200);
      const event = await db.outboxEvent.findFirst({ where: { eventType: 'membership.role_changed', aggregateId: org.membershipOf(viewer) }, orderBy: { occurredAt: 'desc' } });
      expect(event?.payload).toMatchObject({ role: 'ADMIN', previousRole: 'MANAGER' });
    });

    it('requires step-up to remove an ADMIN and blocks the last OWNER from leaving', async () => {
      const owner = await user();
      const admin = await user();
      const viewer = await user();
      const org = await organisation([
        { user: owner, role: 'OWNER' },
        { user: admin, role: 'ADMIN' },
        { user: viewer, role: 'VIEWER' },
      ]);
      const needsStepUp = await http().delete(`/v1/organisations/${org.id}/members/${org.membershipOf(admin)}`).set('Authorization', `Bearer ${await owner.token()}`).expect(401);
      expect(needsStepUp.body.error).toMatchObject({ code: 'STEP_UP_REQUIRED', details: { requiredAal: 'aal2', action: 'REMOVE_PRIVILEGED_MEMBER' } });
      await http().delete(`/v1/organisations/${org.id}/members/${org.membershipOf(admin)}`).set('Authorization', `Bearer ${await owner.token(stepUp)}`).expect(200);
      expect((await db.membership.findUniqueOrThrow({ where: { id: org.membershipOf(admin) } })).status).toBe('REMOVED');

      const lastOwner = await http().delete(`/v1/organisations/${org.id}/members/${org.membershipOf(owner)}`).set('Authorization', `Bearer ${await owner.token(stepUp)}`).expect(409);
      expect(lastOwner.body.error.details.reason).toBe('last_owner');
      await http().delete(`/v1/organisations/${org.id}/members/${org.membershipOf(viewer)}`).set('Authorization', `Bearer ${await viewer.token()}`).expect(200);
      await http().get(`/v1/organisations/${org.id}/members`).set('Authorization', `Bearer ${await viewer.token()}`).expect(404);
    });

    it('re-activates a removed member who accepts a new invitation', async () => {
      const owner = await user();
      const viewer = await user();
      const org = await organisation([
        { user: owner, role: 'OWNER' },
        { user: viewer, role: 'VIEWER' },
      ]);
      await http().delete(`/v1/organisations/${org.id}/members/${org.membershipOf(viewer)}`).set('Authorization', `Bearer ${await owner.token()}`).expect(200);
      const created = await http().post(`/v1/organisations/${org.id}/invitations`).set('Authorization', `Bearer ${await owner.token()}`).send({ email: viewer.email, role: 'OPERATIONS' }).expect(201);
      const accepted = await http().post('/v1/invitations/accept').set('Authorization', `Bearer ${await viewer.token()}`).send({ token: tokenFrom(created.body.data.devAcceptUrl) }).expect(200);
      expect(accepted.body.data.membershipId).toBe(org.membershipOf(viewer));
      expect(await db.membership.findUniqueOrThrow({ where: { id: org.membershipOf(viewer) } })).toMatchObject({ status: 'ACTIVE', role: 'OPERATIONS', removedAt: null });
    });

    it('transfers ownership only with step-up; the previous owner becomes ADMIN', async () => {
      const owner = await user();
      const manager = await user();
      const admin = await user();
      const outsider = await user();
      const org = await organisation([
        { user: owner, role: 'OWNER' },
        { user: manager, role: 'MANAGER' },
        { user: admin, role: 'ADMIN' },
      ]);
      const body = { toMembershipId: org.membershipOf(manager) };
      await http().post(`/v1/organisations/${org.id}/ownership-transfer`).set('Authorization', `Bearer ${await outsider.token(stepUp)}`).send(body).expect(404);
      const notOwner = await http().post(`/v1/organisations/${org.id}/ownership-transfer`).set('Authorization', `Bearer ${await admin.token(stepUp)}`).send(body).expect(403);
      expect(notOwner.body.error.code).toBe('PERMISSION_DENIED');
      const noStepUp = await http().post(`/v1/organisations/${org.id}/ownership-transfer`).set('Authorization', `Bearer ${await owner.token()}`).send(body).expect(401);
      expect(noStepUp.body.error.code).toBe('STEP_UP_REQUIRED');

      const done = await http().post(`/v1/organisations/${org.id}/ownership-transfer`).set('Authorization', `Bearer ${await owner.token(stepUp)}`).send(body).expect(200);
      expect(done.body.data).toEqual({ organisationId: org.id, newOwnerMembershipId: org.membershipOf(manager), previousOwnerMembershipId: org.membershipOf(owner) });
      const roles = await db.membership.findMany({ where: { organisationId: org.id }, select: { userId: true, role: true } });
      expect(Object.fromEntries(roles.map((row) => [row.userId, row.role]))).toMatchObject({ [owner.id]: 'ADMIN', [manager.id]: 'OWNER', [admin.id]: 'ADMIN' });
      const transferred = await db.outboxEvent.findFirst({ where: { eventType: 'organisation.ownership_transferred', aggregateId: org.id } });
      expect(transferred?.payload).toEqual({ organisationId: org.id, fromUserId: owner.id, toUserId: manager.id });
    });
  });

  describe('sign-up referral', () => {
    const bootstrapBody = { termsVersion: TERMS, privacyVersion: PRIVACY, ageConfirmed: true };
    async function bootstrapNewUser(attribution?: object) {
      const userId = randomUUID();
      const token = await mintDevToken(keys.privateJwk, { sub: userId, phone: `+9198${randomDigits(8)}`, phoneVerified: true });
      await http()
        .post('/v1/me/bootstrap')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...bootstrapBody, ...(attribution ? { attribution } : {}) })
        .expect(201);
      const registered = await db.outboxEvent.findFirst({ where: { eventType: 'user.registered', aggregateId: userId } });
      return { userId, token, registeredReferral: (registered?.payload as { referralCode?: string | null } | undefined)?.referralCode };
    }
    async function referralCodeOf(ownerId: string) {
      const code = `R${randomDigits(7)}`;
      await db.referralCode.create({ data: { code, ownerType: 'USER', ownerId, programme: 'buyer_to_buyer' } });
      return code;
    }

    it('attributes the first-touch code (falling back to last touch) inside the bootstrap, once', async () => {
      const referrer = await user();
      const first = await referralCodeOf(referrer.id);
      const last = await referralCodeOf((await user()).id);

      const both = await bootstrapNewUser({ firstTouch: { referralCode: first.toLowerCase() }, lastTouch: { referralCode: last } });
      const attributions = await db.referralAttribution.findMany({ where: { refereeUserId: both.userId }, include: { referralCode: true } });
      expect(attributions.map((row) => row.referralCode.code)).toEqual([first]);
      expect(both.registeredReferral).toBe(first);

      const lastOnly = await bootstrapNewUser({ lastTouch: { referralCode: last } });
      expect(await db.referralAttribution.count({ where: { refereeUserId: lastOnly.userId } })).toBe(1);

      // A repeat bootstrap of an existing user never attributes again.
      await http()
        .post('/v1/me/bootstrap')
        .set('Authorization', `Bearer ${lastOnly.token}`)
        .send({ ...bootstrapBody, attribution: { firstTouch: { referralCode: first } } })
        .expect(200);
      expect(await db.referralAttribution.count({ where: { refereeUserId: lastOnly.userId } })).toBe(1);
    });

    it('never fails sign-up for an unknown or disabled code, or when attribution itself errors', async () => {
      const unknown = await bootstrapNewUser({ firstTouch: { referralCode: 'NOPE1234' } });
      expect(await db.user.count({ where: { id: unknown.userId } })).toBe(1);
      expect(unknown.registeredReferral).toBeNull();

      const disabled = await referralCodeOf((await user()).id);
      await db.referralCode.update({ where: { code: disabled }, data: { disabledAt: new Date() } });
      const withDisabled = await bootstrapNewUser({ firstTouch: { referralCode: disabled } });
      expect(await db.referralAttribution.count({ where: { refereeUserId: withDisabled.userId } })).toBe(0);

      // A database error inside attribution is rolled back to the savepoint; the rest commits.
      const referrals = app.get(ReferralService);
      const spy = vi.spyOn(referrals, 'attributeInTx').mockImplementationOnce(async (tx) => {
        await tx.$executeRaw`SELECT 1 / 0`;
        throw new Error('unreachable');
      });
      try {
        const failing = await bootstrapNewUser({ firstTouch: { referralCode: await referralCodeOf((await user()).id) } });
        expect(spy).toHaveBeenCalledOnce();
        expect(await db.user.count({ where: { id: failing.userId } })).toBe(1);
        expect(await db.referralAttribution.count({ where: { refereeUserId: failing.userId } })).toBe(0);
        expect(failing.registeredReferral).toBeNull();
        const me = await http().get('/v1/me').set('Authorization', `Bearer ${failing.token}`).expect(200);
        expect(me.body.data.needsConsent).toBe(false);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('account (/v1/me/*)', () => {
    it('lists the current session and identities (jwt_claims: incomplete session list)', async () => {
      const member = await user();
      const sessions = await http().get('/v1/me/sessions').set('Authorization', `Bearer ${await member.token({ sessionId: randomUUID() })}`).set('User-Agent', 'vitest-agent').expect(200);
      expect(sessions.body.data).toMatchObject({ complete: false, sessions: [{ current: true, userAgent: 'vitest-agent', aal: 'aal1' }] });
      const identities = await http().get('/v1/me/identities').set('Authorization', `Bearer ${await member.token({ provider: 'phone' })}`).expect(200);
      expect(identities.body.data).toMatchObject({ identities: [{ provider: 'phone' }], canUnlink: false });
    });

    it('records a data export request once while it is open', async () => {
      const member = await user();
      const auth = `Bearer ${await member.token()}`;
      const first = await http().post('/v1/me/data-export').set('Authorization', auth).send({}).expect(202);
      const second = await http().post('/v1/me/data-export').set('Authorization', auth).send({}).expect(202);
      expect(second.body.data.id).toBe(first.body.data.id);
      expect(first.body.data).toMatchObject({ type: 'ACCESS', status: 'RECEIVED', blockers: [] });
      const list = await http().get('/v1/me/data-requests').set('Authorization', auth).expect(200);
      expect(list.body.data.requests).toHaveLength(1);
    });

    it('schedules deletion after a recent sign-in, and cancels it', async () => {
      const member = await user();
      const stale = await http().post('/v1/me/deletion-request').set('Authorization', `Bearer ${await member.token({ signedInSecondsAgo: 3600 })}`).send({ confirm: true }).expect(401);
      expect(stale.body.error.code).toBe('REAUTH_REQUIRED');
      const scheduled = await http().post('/v1/me/deletion-request').set('Authorization', `Bearer ${await member.token()}`).send({ confirm: true, reason: 'Testing' }).expect(200);
      expect(scheduled.body.data).toMatchObject({ blocked: false, request: { type: 'ERASURE', status: 'IN_PROGRESS' } });
      expect(new Date(scheduled.body.data.scheduledFor).getTime() - Date.now()).toBeGreaterThan(13 * 86_400_000);
      expect((await db.user.findUniqueOrThrow({ where: { id: member.id } })).status).toBe('PENDING_DELETION');

      const status = await http().get('/v1/me/deletion-request').set('Authorization', `Bearer ${await member.token()}`).expect(200);
      expect(status.body.data.scheduledFor).toBe(scheduled.body.data.scheduledFor);
      const cancelled = await http().delete('/v1/me/deletion-request').set('Authorization', `Bearer ${await member.token()}`).expect(200);
      expect(cancelled.body.data).toEqual({ request: null, blocked: false, scheduledFor: null });
      expect((await db.user.findUniqueOrThrow({ where: { id: member.id } })).status).toBe('ACTIVE');
      const types = (await db.outboxEvent.findMany({ where: { aggregateId: member.id, eventType: { startsWith: 'user.deletion' } } })).map((event) => event.eventType);
      expect(types.sort()).toEqual(['user.deletion_cancelled', 'user.deletion_requested']);
    });

    it('keeps workspace owners active with a blocker until ownership moves', async () => {
      const owner = await user();
      await organisation([{ user: owner, role: 'OWNER' }]);
      const blocked = await http().post('/v1/me/deletion-request').set('Authorization', `Bearer ${await owner.token()}`).send({ confirm: true }).expect(200);
      expect(blocked.body.data).toMatchObject({ blocked: true, scheduledFor: null, request: { status: 'PENDING_BLOCKERS', blockers: [{ code: 'WORKSPACE_OWNER', source: 'identity.workspace_ownership' }] } });
      expect((await db.user.findUniqueOrThrow({ where: { id: owner.id } })).status).toBe('ACTIVE');
    });

    it('limits phone changes to two per 30 days', async () => {
      const member = await user();
      const auth = `Bearer ${await member.token()}`;
      const fresh = await http().post('/v1/me/contact-change-intent').set('Authorization', auth).send({ field: 'phone' }).expect(200);
      expect(fresh.body.data).toMatchObject({ field: 'phone', allowed: true, changesLast30d: 0, limit: 2 });
      for (let i = 0; i < 2; i += 1) {
        await db.outboxEvent.create({
          data: { eventType: 'user.contact_changed', aggregateType: 'User', aggregateId: member.id, payload: { userId: member.id, field: 'phone', verified: true } },
        });
      }
      const limited = await http().post('/v1/me/contact-change-intent').set('Authorization', auth).send({ field: 'phone' }).expect(200);
      expect(limited.body.data).toMatchObject({ allowed: false, changesLast30d: 2 });
      expect(limited.body.data.retryAfter).not.toBeNull();
      const email = await http().post('/v1/me/contact-change-intent').set('Authorization', auth).send({ field: 'email' }).expect(200);
      expect(email.body.data).toMatchObject({ allowed: true, limit: null });
    });
  });
});
