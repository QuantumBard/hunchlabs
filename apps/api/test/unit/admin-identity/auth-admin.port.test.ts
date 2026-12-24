import { describe, expect, it, vi } from 'vitest';

import { loadApiEnv } from '../../../src/config/api-config.module';
import { createAuthAdminPort, MockAuthAdmin, SupabaseAuthAdmin } from '../../../src/modules/admin-identity/infrastructure/auth-admin.port';

const USER_ID = '6f1c1c9e-6f0f-4a4b-9a55-0d6d1f1e2a10';
const BASE = 'http://127.0.0.1:55321';

function env(overrides: Record<string, string | undefined>) {
  return loadApiEnv({
    NODE_ENV: 'test',
    APP_ENV: 'local',
    DATABASE_URL: 'postgresql://hunchlabs:hunchlabs@localhost:5432/hunchlabs_admin_test?schema=public',
    ENCRYPTION_KEY: 'test-encryption-key-test-encryption-key',
    ALLOWED_ORIGINS: 'http://localhost:3001',
    GIT_SHA: 'abc1234',
    ...overrides,
  });
}

const fakePrisma = () => ({ $executeRaw: vi.fn(async () => 1) });

describe('createAuthAdminPort', () => {
  it('uses the mock with jwt_claims (explicit, or the local default) even when the secret key is set', () => {
    expect(createAuthAdminPort(env({ AUTH_SNAPSHOT_SOURCE: 'jwt_claims', SUPABASE_URL: BASE, SUPABASE_SECRET_KEY: 'sb_secret_x' }), fakePrisma() as never)).toBeInstanceOf(MockAuthAdmin);
    expect(createAuthAdminPort(env({ SUPABASE_URL: BASE, SUPABASE_SECRET_KEY: 'sb_secret_x' }), fakePrisma() as never)).toBeInstanceOf(MockAuthAdmin);
    expect(createAuthAdminPort(env({ AUTH_DEV_JWKS_FILE: '/dev/null' }), fakePrisma() as never)).toBeInstanceOf(MockAuthAdmin);
  });

  it('uses the real adapter with supabase_api, without the DB session-revocation path', async () => {
    const prisma = fakePrisma();
    const port = createAuthAdminPort(env({ AUTH_SNAPSHOT_SOURCE: 'supabase_api', SUPABASE_URL: BASE, SUPABASE_SECRET_KEY: 'sb_secret_x' }), prisma as never);
    expect(port).toBeInstanceOf(SupabaseAuthAdmin);
    await port.revokeAllSessions(USER_ID);
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('revokes sessions through the DB function with supabase_db', async () => {
    const prisma = fakePrisma();
    await new SupabaseAuthAdmin(BASE, 'sb_secret_x', prisma as never, 'db').revokeAllSessions(USER_ID);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });
});

describe('SupabaseAuthAdmin.deleteMfaFactors', () => {
  it('lists the factors and deletes each one with the secret key', async () => {
    const calls: Array<{ url: string; method: string; apikey: string | undefined }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url: String(url), method, apikey: (init?.headers as Record<string, string>)['apikey'] });
      if (method === 'GET') return new Response(JSON.stringify([{ id: 'f-1', factor_type: 'totp' }, { id: 'f-2', factor_type: 'totp' }]), { status: 200 });
      return new Response('{}', { status: 200 });
    });
    const port = new SupabaseAuthAdmin(`${BASE}/`, 'sb_secret_x', fakePrisma() as never, 'none', fetchImpl as unknown as typeof fetch);

    await expect(port.deleteMfaFactors(USER_ID)).resolves.toBe(2);
    expect(calls).toEqual([
      { url: `${BASE}/auth/v1/admin/users/${USER_ID}/factors`, method: 'GET', apikey: 'sb_secret_x' },
      { url: `${BASE}/auth/v1/admin/users/${USER_ID}/factors/f-1`, method: 'DELETE', apikey: 'sb_secret_x' },
      { url: `${BASE}/auth/v1/admin/users/${USER_ID}/factors/f-2`, method: 'DELETE', apikey: 'sb_secret_x' },
    ]);
  });

  it('converges after a partial failure: the retry skips factors already gone (404)', async () => {
    // Stateful fake GoTrue: f-1 deletes fine, f-2 is refused once, the list may still show f-1 (stale read).
    const factors = new Map([
      ['f-1', true],
      ['f-2', true],
    ]);
    let refuseF2 = true;
    const deletes: Array<{ id: string; status: number }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if ((init?.method ?? 'GET') === 'GET') {
        return new Response(JSON.stringify([{ id: 'f-1' }, { id: 'f-2' }]), { status: 200 });
      }
      const id = target.slice(target.lastIndexOf('/') + 1);
      let status = 200;
      if (!factors.has(id)) status = 404;
      else if (id === 'f-2' && refuseF2) {
        refuseF2 = false;
        status = 503;
      } else factors.delete(id);
      deletes.push({ id, status });
      return new Response('{}', { status });
    });
    const port = new SupabaseAuthAdmin(BASE, 'sb_secret_x', fakePrisma() as never, 'none', fetchImpl as unknown as typeof fetch);

    await expect(port.deleteMfaFactors(USER_ID)).rejects.toThrow('HTTP 503');
    await expect(port.deleteMfaFactors(USER_ID)).resolves.toBe(1);
    expect(deletes).toEqual([
      { id: 'f-1', status: 200 },
      { id: 'f-2', status: 503 },
      { id: 'f-1', status: 404 },
      { id: 'f-2', status: 200 },
    ]);
    expect(factors.size).toBe(0);
  });

  it('gives each call at most 5 s and stops once the 15 s budget is spent', async () => {
    let clock = 1_000_000;
    const timeouts: number[] = [];
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      timeouts.push(ms);
      return new AbortController().signal;
    });
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      clock += 6_000; // every call is slow
      if ((init?.method ?? 'GET') === 'GET') return new Response(JSON.stringify([{ id: 'f-1' }, { id: 'f-2' }, { id: 'f-3' }]), { status: 200 });
      return new Response('{}', { status: 200 });
    });
    const port = new SupabaseAuthAdmin(BASE, 'sb_secret_x', fakePrisma() as never, 'none', fetchImpl as unknown as typeof fetch, () => clock);
    try {
      await expect(port.deleteMfaFactors(USER_ID)).rejects.toThrow('time budget exhausted');
      expect(timeouts).toEqual([5_000, 5_000, 3_000]);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it('throws when Supabase refuses, so the approval rolls back', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 500 }));
    const port = new SupabaseAuthAdmin(BASE, 'sb_secret_x', fakePrisma() as never, 'none', fetchImpl as unknown as typeof fetch);
    await expect(port.deleteMfaFactors(USER_ID)).rejects.toThrow('HTTP 500');
  });
});
