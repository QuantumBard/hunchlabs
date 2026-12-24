import { describe, expect, it } from 'vitest';

import { ApiException } from '../../../src/common/errors/api.exception';
import { coarseIp } from '../../../src/modules/identity/account/account.service';
import { SupabaseApiAuthFacts, toSnapshot } from '../../../src/modules/identity/auth-facts/supabase-api-auth-facts';

const USER_ID = '6e0ca185-d09a-42c3-9694-3b4526226a3b';

const gotrueUser = {
  id: USER_ID,
  email: 'Meera@KoraFoods.in',
  phone: '919000000004',
  email_confirmed_at: '2026-12-24T10:00:00Z',
  phone_confirmed_at: '2026-12-24T10:09:41.537543Z',
  identities: [
    { provider: 'phone', created_at: '2026-12-24T10:09:41Z', last_sign_in_at: '2026-12-24T10:09:41Z' },
    { provider: 'email', created_at: '2026-12-24T10:00:00Z', last_sign_in_at: null },
  ],
  factors: [
    { factor_type: 'totp', status: 'unverified' },
    { factor_type: 'totp', status: 'verified' },
  ],
  user_metadata: { email_verified: false, phone_verified: false },
};

function source(responses: Array<() => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>>) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const facts = new SupabaseApiAuthFacts(
    'http://127.0.0.1:55321/',
    'sb_secret_unit_test',
    60,
    async (url, init) => {
      calls.push({ url, headers: init.headers as Record<string, string> });
      const next = responses.shift();
      if (!next) throw new Error('unexpected call');
      return next();
    },
  );
  return { facts, calls };
}

const ok = (body: unknown) => async () => ({ ok: true, status: 200, json: async () => body });

describe('supabase_api auth facts (GoTrue admin API)', () => {
  it('reads verification from confirmed_at timestamps and verified factors, never user_metadata', () => {
    const snapshot = toSnapshot(gotrueUser, USER_ID);
    expect(snapshot).toMatchObject({
      id: USER_ID,
      email: 'meera@korafoods.in',
      phone: '+919000000004',
      hasVerifiedTotp: true,
    });
    expect(snapshot.emailConfirmedAt?.toISOString()).toBe('2026-12-24T10:00:00.000Z');
    expect(snapshot.phoneConfirmedAt).not.toBeNull();
    expect(snapshot.identities.map((identity) => identity.provider)).toEqual(['phone', 'email']);

    const phoneOnly = toSnapshot({ id: USER_ID, email: '', phone: '919000000004', phone_confirmed_at: null, factors: [{ factor_type: 'totp', status: 'unverified' }] }, USER_ID);
    expect(phoneOnly).toMatchObject({ email: null, emailConfirmedAt: null, phoneConfirmedAt: null, hasVerifiedTotp: false });
  });

  it('calls the admin endpoint with the secret key and caches per user', async () => {
    const { facts, calls } = source([ok(gotrueUser)]);
    await facts.snapshotByUserId(USER_ID);
    await facts.snapshotByUserId(USER_ID);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`http://127.0.0.1:55321/auth/v1/admin/users/${USER_ID}`);
    expect(calls[0]?.headers.apikey).toBe('sb_secret_unit_test');
  });

  it('returns null for unknown users and fails closed with 503 otherwise', async () => {
    const missing = source([async () => ({ ok: false, status: 404, json: async () => ({}) })]);
    await expect(missing.facts.snapshotByUserId(USER_ID)).resolves.toBeNull();

    const broken = source([async () => ({ ok: false, status: 500, json: async () => ({}) })]);
    const error = await broken.facts.snapshotByUserId(USER_ID).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).getStatus()).toBe(503);

    const down = source([
      async () => {
        throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      },
      ok(gotrueUser),
    ]);
    await expect(down.facts.snapshotByUserId(USER_ID)).rejects.toBeInstanceOf(ApiException);
    // Failures are not cached: the next request retries.
    await expect(down.facts.snapshotByUserId(USER_ID)).resolves.toMatchObject({ id: USER_ID });
  });
});

describe('coarse IPs for the sessions list', () => {
  it('hides the host part', () => {
    expect(coarseIp('203.0.113.42')).toBe('203.0.113.x');
    expect(coarseIp('::ffff:127.0.0.1')).toBe('127.0.0.x');
    expect(coarseIp('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe('2001:db8:85a3::/48');
    expect(coarseIp(null)).toBeNull();
  });
});
