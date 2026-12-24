import { afterEach, describe, expect, it, vi } from 'vitest';

async function cspFor(env: Record<string, string>): Promise<Record<string, string>> {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const { default: config } = await import('../next.config');
  const [rule] = (await config.headers?.()) ?? [];
  const csp = rule?.headers.find((header) => header.key === 'Content-Security-Policy')?.value ?? '';
  return Object.fromEntries(
    csp.split(';').map((directive) => {
      const [name = '', ...sources] = directive.trim().split(/\s+/);
      return [name, sources.join(' ')];
    }),
  );
}

describe('admin Content-Security-Policy', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('allows images from the API origin, which serves uploads outside hosted envs', async () => {
    const csp = await cspFor({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'http://localhost:4200/v1', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55321' });
    expect(csp['img-src']?.split(' ')).toEqual(expect.arrayContaining(["'self'", 'data:', 'https:', 'http://127.0.0.1:55321', 'http://localhost:4200']));
    expect(csp['connect-src']).toContain('http://localhost:4200');
  });

  it('allows the default dev API origin in development', async () => {
    const csp = await cspFor({ NODE_ENV: 'development', NEXT_PUBLIC_API_BASE_URL: '' });
    expect(csp['img-src']).toContain('http://localhost:4000');
  });

  it('adds no plain-http image origin in production beyond the configured ones', async () => {
    const csp = await cspFor({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.hunchlabs.in', NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co' });
    expect(csp['img-src']?.split(' ').filter((source) => source.startsWith('http:'))).toEqual([]);
  });
});
