import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { requestEmailCode, verifyEmailCode } from '@/app/sign-in/actions';

const mocks = vi.hoisted(() => {
  type Verified = { data: { user: { email: string } | null }; error: null };
  const signInWithOtp = vi.fn<(input: unknown) => Promise<{ error: null }>>(async () => ({ error: null }));
  const verifyOtp = vi.fn<(input: unknown) => Promise<Verified>>(async () => ({ data: { user: { email: 'alice@hunchlabs.in' } }, error: null }));
  const signOut = vi.fn<(input: unknown) => Promise<{ error: null }>>(async () => ({ error: null }));
  return {
    signInWithOtp,
    verifyOtp,
    signOut,
    createSupabaseServerClient: vi.fn(async () => ({ auth: { signInWithOtp, verifyOtp, signOut } })),
    redirect: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT ${url}`);
    }),
    touchActivity: vi.fn(async () => undefined),
  };
});

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock('@/lib/auth/activity-cookie', () => ({ touchActivity: mocks.touchActivity }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'localhost:3140' }) }));

const { signInWithOtp, verifyOtp, signOut, createSupabaseServerClient, redirect, touchActivity } = mocks;

const start = { step: 'email' as const, email: '', message: null };

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe('dev e-mail OTP server actions', () => {
  beforeEach(() => {
    vi.stubEnv('STAFF_EMAIL_DOMAINS', 'hunchlabs.in');
    vi.stubEnv('ADMIN_DEV_EMAIL_SIGNIN', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it.each([
    ['APP_ENV=production', { APP_ENV: 'production', NODE_ENV: 'production' }],
    ['APP_ENV=staging', { APP_ENV: 'staging', NODE_ENV: 'production' }],
    ['NEXT_PUBLIC_APP_ENV=production only', { APP_ENV: '', NEXT_PUBLIC_APP_ENV: 'production', NODE_ENV: 'production' }],
    ['NODE_ENV=production, no APP_ENV', { APP_ENV: '', NODE_ENV: 'production' }],
  ])('refuses to send or verify a code with %s, without calling Supabase', async (_label, env) => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value === '' ? undefined : value);

    const requested = await requestEmailCode(start, form({ email: 'alice@hunchlabs.in' }));
    expect(requested.step).toBe('email');
    expect(requested.message).toMatch(/Staff sign in with Google/);

    const verified = await verifyEmailCode({ ...start, step: 'code', email: 'alice@hunchlabs.in' }, form({ email: 'alice@hunchlabs.in', code: '123456', next: '/' }));
    expect(verified.step).toBe('email');
    expect(verified.message).toMatch(/Staff sign in with Google/);

    expect(createSupabaseServerClient).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(touchActivity).not.toHaveBeenCalled();
  });

  it('runs real Supabase OTP against the local stack, staff domain only', async () => {
    vi.stubEnv('APP_ENV', 'local');
    vi.stubEnv('NODE_ENV', 'development');

    const outsider = await requestEmailCode(start, form({ email: 'someone@gmail.com' }));
    expect(outsider.message).toMatch(/staff e-mail/);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();

    const requested = await requestEmailCode(start, form({ email: ' Alice@HunchLabs.in ' }));
    expect(requested).toMatchObject({ step: 'code', email: 'alice@hunchlabs.in' });
    expect(signInWithOtp).toHaveBeenCalledWith({ email: 'alice@hunchlabs.in', options: { shouldCreateUser: true } });

    await expect(verifyEmailCode(requested, form({ email: 'alice@hunchlabs.in', code: '654321', next: '//evil.example' }))).rejects.toThrow('NEXT_REDIRECT /');
    expect(verifyOtp).toHaveBeenCalledWith({ email: 'alice@hunchlabs.in', token: '654321', type: 'email' });
    expect(touchActivity).toHaveBeenCalledOnce();
  });

  it('rejects a malformed code before calling Supabase', async () => {
    vi.stubEnv('APP_ENV', 'local');
    const result = await verifyEmailCode({ ...start, step: 'code', email: 'alice@hunchlabs.in' }, form({ email: 'alice@hunchlabs.in', code: 'abc' }));
    expect(result).toMatchObject({ step: 'code', message: 'Enter the code from the e-mail, or paste its confirmation link.' });
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it('accepts the confirmation link that default local templates send, verified by Supabase', async () => {
    vi.stubEnv('APP_ENV', 'local');
    const link = 'http://127.0.0.1:55321/auth/v1/verify?token=3EA467F937D9A8C5BF728E1C45D6A6315BA70536C87DE2AC0253423A&type=signup&redirect_to=http://localhost:3000';
    await expect(verifyEmailCode({ ...start, step: 'code', email: 'alice@hunchlabs.in' }, form({ email: 'alice@hunchlabs.in', code: link, next: '/staff' }))).rejects.toThrow('NEXT_REDIRECT /staff');
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: '3ea467f937d9a8c5bf728e1c45d6a6315ba70536c87de2ac0253423a', type: 'email' });
  });

  it('drops the session when a pasted link belongs to another account', async () => {
    vi.stubEnv('APP_ENV', 'local');
    verifyOtp.mockResolvedValueOnce({ data: { user: { email: 'mallory@hunchlabs.in' } }, error: null });
    const result = await verifyEmailCode({ ...start, step: 'code', email: 'alice@hunchlabs.in' }, form({ email: 'alice@hunchlabs.in', code: 'ab'.repeat(28) }));
    expect(result).toMatchObject({ step: 'email', message: expect.stringMatching(/different account/) });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(redirect).not.toHaveBeenCalled();
    expect(touchActivity).not.toHaveBeenCalled();
  });
});
