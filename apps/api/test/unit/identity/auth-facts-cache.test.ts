import { describe, expect, it } from 'vitest';

import { SupabaseDbAuthFacts } from '../../../src/modules/identity/auth-facts/auth-facts';
import { SupabaseApiAuthFacts } from '../../../src/modules/identity/auth-facts/supabase-api-auth-facts';
import type { VerifiedAccessToken } from '../../../src/modules/identity/jwt/supabase-jwt.verifier';

const USER_ID = '6e0ca185-d09a-42c3-9694-3b4526226a3b';

function token(issuedAt: number, sessionId = 'f2f8b6f0-4a1c-4f6b-9a39-7c51f8d1c001'): VerifiedAccessToken {
  return { sub: USER_ID, sessionId, aal: 'aal1', amr: [], email: null, phone: '+919000000001', provider: 'phone', issuedAt, expiresAt: issuedAt + 900, dev: null };
}

/** GoTrue admin user whose e-mail is confirmed from the second lookup on (a verified contact change). */
function gotrue() {
  let lookups = 0;
  const facts = new SupabaseApiAuthFacts('http://127.0.0.1:55321', 'sb_secret_unit_test', 60, async () => {
    lookups += 1;
    const confirmed = lookups > 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: USER_ID,
        phone: '919000000001',
        phone_confirmed_at: '2026-12-24T10:00:00Z',
        email: confirmed ? 'asha.seller@example.com' : '',
        email_confirmed_at: confirmed ? '2026-12-24T10:05:00Z' : null,
        identities: [],
        factors: [],
      }),
    };
  });
  return { facts, lookups: () => lookups };
}

/** `identity_private.auth_user_snapshot` stand-in with the same "confirmed on the second read" shape. */
function database() {
  let lookups = 0;
  const prisma = {
    $queryRaw: async () => {
      lookups += 1;
      const confirmed = lookups > 1;
      return [
        {
          id: USER_ID,
          email: confirmed ? 'asha.seller@example.com' : null,
          phone: '919000000001',
          email_confirmed_at: confirmed ? new Date('2026-12-24T10:05:00Z') : null,
          phone_confirmed_at: new Date('2026-12-24T10:00:00Z'),
          identities: [],
          has_verified_totp: false,
        },
      ];
    },
  };
  const facts = new SupabaseDbAuthFacts(prisma as never, 60);
  return { facts, lookups: () => lookups };
}

describe.each([
  ['supabase_api', gotrue],
  ['supabase_db', database],
])('%s auth snapshot cache', (_name, make) => {
  it('serves a repeated token from cache but gives a refreshed token (new iat) a fresh snapshot', async () => {
    const { facts, lookups } = make();
    expect((await facts.snapshot(token(1_000)))?.emailConfirmedAt).toBeNull();
    expect((await facts.snapshot(token(1_000)))?.emailConfirmedAt).toBeNull();
    expect(lookups()).toBe(1);

    // The web refreshes its session right after verifying a new e-mail: the change shows at once.
    const refreshed = await facts.snapshot(token(1_030));
    expect(refreshed).toMatchObject({ email: 'asha.seller@example.com' });
    expect(refreshed?.emailConfirmedAt).not.toBeNull();
    expect(lookups()).toBe(2);
  });

  it('invalidate drops every cached snapshot of the user, per token and per user id', async () => {
    const { facts, lookups } = make();
    await facts.snapshot(token(1_000));
    await facts.snapshotByUserId(USER_ID);
    expect(lookups()).toBe(2);

    facts.invalidate(USER_ID);
    await facts.snapshot(token(1_000));
    await facts.snapshotByUserId(USER_ID);
    expect(lookups()).toBe(4);
  });
});
