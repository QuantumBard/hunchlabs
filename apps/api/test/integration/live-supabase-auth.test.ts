import { createHmac, randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';
import { PrismaClient } from '@hunchlabs/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { loadApiEnv } from '../../src/config/api-config.module';

/**
 * Real Supabase Auth (local stack) → API, with `AUTH_SNAPSHOT_SOURCE=supabase_api`: real ES256
 * tokens from GoTrue, verified contacts and TOTP factors read from the admin API, aal2 step-up.
 * Opt-in: set LIVE_SUPABASE_URL, LIVE_SUPABASE_PUBLISHABLE_KEY, LIVE_SUPABASE_SECRET_KEY and
 * LIVE_MAILPIT_URL on the command line (never in a tracked file). Uses the stack's test phone
 * number +919000000004 (code 123456, no SMS) and fresh e-mail users that are deleted afterwards.
 */
const SUPABASE_URL = process.env.LIVE_SUPABASE_URL?.replace(/\/+$/, '');
const PUBLISHABLE_KEY = process.env.LIVE_SUPABASE_PUBLISHABLE_KEY;
const SECRET_KEY = process.env.LIVE_SUPABASE_SECRET_KEY;
const MAILPIT_URL = (process.env.LIVE_MAILPIT_URL ?? 'http://127.0.0.1:55324').replace(/\/+$/, '');
const LIVE = Boolean(SUPABASE_URL && PUBLISHABLE_KEY && SECRET_KEY);

const TEST_PHONE = '+919000000004';
const TEST_PHONE_CODE = '123456';

type Session = { access_token: string; user: { id: string } };

async function gotrue<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method: init.method ?? 'POST',
    headers: {
      apikey: PUBLISHABLE_KEY!,
      'content-type': 'application/json',
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GoTrue ${path} → ${response.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

async function adminDeleteUser(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: 'DELETE',
    headers: { apikey: SECRET_KEY!, authorization: `Bearer ${SECRET_KEY}` },
  });
}

/**
 * Reads the newest Mailpit message to `address`: the 6-digit code (code-only templates from
 * packages/email) or, until the stack is restarted with those templates, the link's token hash.
 */
async function emailCredential(address: string): Promise<{ token: string } | { token_hash: string; type: string }> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const list = (await (await fetch(`${MAILPIT_URL}/api/v1/messages?limit=50`)).json()) as {
      messages: Array<{ ID: string; To: Array<{ Address: string }> }>;
    };
    const message = list.messages.find((entry) => entry.To.some((to) => to.Address.toLowerCase() === address));
    if (message) {
      const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${message.ID}`)).json()) as { Text?: string };
      const text = full.Text ?? '';
      const link = /[?&]token=([0-9a-f]{20,})&(?:amp;)?type=([a-z_]+)/.exec(text);
      if (link) return { token_hash: link[1]!, type: link[2]! };
      const code = /\b(\d{6})\b/.exec(text)?.[1];
      if (code) return { token: code };
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No sign-in e-mail for ${address}`);
}

async function emailSignIn(address: string): Promise<Session> {
  await gotrue('/otp', { body: { email: address, create_user: true } });
  const credential = await emailCredential(address);
  return gotrue<Session>('/verify', { body: 'token' in credential ? { type: 'email', email: address, token: credential.token } : credential });
}

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits) for the enrolled factor's base32 secret. */
function totp(secretBase32: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secretBase32.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0xf;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, '0');
}

describe.skipIf(!LIVE)('live local Supabase Auth → API (supabase_api facts)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  const createdUsers: string[] = [];
  const http = () => request(app.getHttpServer());

  async function bootstrap(token: string) {
    const me = await http().get('/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
    if (!me.body.data.provisioned) {
      await http()
        .post('/v1/me/bootstrap')
        .set('Authorization', `Bearer ${token}`)
        .send({
          termsVersion: DEFAULT_LEGAL_DOCUMENT_VERSIONS.termsOfService,
          privacyVersion: DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice,
          ageConfirmed: true,
          surface: 'live_test',
        })
        .expect(201);
    }
    return (await http().get('/v1/me').set('Authorization', `Bearer ${token}`).expect(200)).body.data;
  }

  beforeAll(async () => {
    const env = loadApiEnv({
      NODE_ENV: 'test',
      APP_ENV: 'local',
      DATABASE_URL: process.env.DATABASE_URL,
      ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key',
      SUPABASE_URL,
      SUPABASE_SECRET_KEY: SECRET_KEY,
      AUTH_SNAPSHOT_SOURCE: 'supabase_api',
      ALLOWED_ORIGINS: 'http://localhost:3000',
      REDIS_URL: 'redis://127.0.0.1:1',
      APP_BASE_URL: 'http://localhost:3000',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forEnv(env)] }).compile();
    app = moduleRef.createNestApplication({ logger: ['error'], rawBody: true });
    configureApp(app, env);
    await app.init();
    db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL! });
  });

  afterAll(async () => {
    for (const id of createdUsers) await adminDeleteUser(id);
    await app?.close();
    await db?.$disconnect();
  });

  it('phone OTP sign-in: real token, phone verified from GoTrue (not user_metadata)', async () => {
    // A re-run within the 60 s resend window is refused; the earlier code is still valid.
    await gotrue('/otp', { body: { phone: TEST_PHONE, create_user: true } }).catch((error: Error) => {
      if (!/over_sms_send_rate_limit/.test(error.message)) throw error;
    });
    const session = await gotrue<Session>('/verify', { body: { type: 'sms', phone: TEST_PHONE, token: TEST_PHONE_CODE } });
    const me = await bootstrap(session.access_token);
    expect(me).toMatchObject({ provisioned: true, needsConsent: false, user: { phone: TEST_PHONE, phoneVerified: true }, session: { aal: 'aal1' } });
    const row = await db.user.findUniqueOrThrow({ where: { id: session.user.id } });
    expect(row.phoneE164).toBe(TEST_PHONE);
    expect(row.phoneVerifiedAt).not.toBeNull();
  });

  it('e-mail OTP users: invitation accept with a GoTrue-verified e-mail, then TOTP step-up for ownership transfer', async () => {
    const ownerEmail = `live-owner-${randomUUID().slice(0, 8)}@example.test`;
    const inviteeEmail = `live-invitee-${randomUUID().slice(0, 8)}@example.test`;
    const owner = await emailSignIn(ownerEmail);
    const invitee = await emailSignIn(inviteeEmail);
    createdUsers.push(owner.user.id, invitee.user.id);
    expect((await bootstrap(owner.access_token)).user).toMatchObject({ email: ownerEmail, emailVerified: true });
    expect((await bootstrap(invitee.access_token)).user).toMatchObject({ email: inviteeEmail, emailVerified: true });

    const org = await db.organisation.create({ data: { displayName: 'Live Test Org', slug: `live-${randomUUID().slice(0, 8)}`, createdById: owner.user.id } });
    const ownerMembership = await db.membership.create({ data: { organisationId: org.id, userId: owner.user.id, role: 'OWNER', joinedAt: new Date() } });

    const invited = await http()
      .post(`/v1/organisations/${org.id}/invitations`)
      .set('Authorization', `Bearer ${owner.access_token}`)
      .send({ email: inviteeEmail, role: 'MANAGER' })
      .expect(201);
    const token = new URL(invited.body.data.devAcceptUrl).searchParams.get('token');
    const accepted = await http().post('/v1/invitations/accept').set('Authorization', `Bearer ${invitee.access_token}`).send({ token }).expect(200);
    expect(accepted.body.data).toMatchObject({ organisationId: org.id, role: 'MANAGER' });

    // aal1 → STEP_UP_REQUIRED; enrol + verify TOTP with GoTrue → aal2 → transfer succeeds.
    const body = { toMembershipId: accepted.body.data.membershipId };
    const refused = await http().post(`/v1/organisations/${org.id}/ownership-transfer`).set('Authorization', `Bearer ${owner.access_token}`).send(body).expect(401);
    expect(refused.body.error.code).toBe('STEP_UP_REQUIRED');

    const factor = await gotrue<{ id: string; totp: { secret: string } }>('/factors', {
      token: owner.access_token,
      body: { factor_type: 'totp', friendly_name: 'live-test' },
    });
    const challenge = await gotrue<{ id: string }>(`/factors/${factor.id}/challenge`, { token: owner.access_token, body: {} });
    const stepped = await gotrue<Session>(`/factors/${factor.id}/verify`, {
      token: owner.access_token,
      body: { challenge_id: challenge.id, code: totp(factor.totp.secret) },
    });
    const claims = JSON.parse(Buffer.from(stepped.access_token.split('.')[1]!, 'base64url').toString('utf8')) as { aal: string; amr: Array<{ method: string }> };
    expect(claims.aal).toBe('aal2');
    expect(claims.amr.map((entry) => entry.method)).toContain('totp');

    const done = await http().post(`/v1/organisations/${org.id}/ownership-transfer`).set('Authorization', `Bearer ${stepped.access_token}`).send(body).expect(200);
    expect(done.body.data).toMatchObject({ newOwnerMembershipId: accepted.body.data.membershipId, previousOwnerMembershipId: ownerMembership.id });

    const me = await http().get('/v1/me').set('Authorization', `Bearer ${stepped.access_token}`).expect(200);
    expect(me.body.data.session).toMatchObject({ aal: 'aal2', mfaVerified: true, mfaEnrolled: true });
  });
});
