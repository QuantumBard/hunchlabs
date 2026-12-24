import { describe, expect, it } from 'vitest';

import {
  apiEnvSchema,
  compactEnv,
  resolveAllowedOrigins,
  isHostedEnvironment,
  resolveAuthSnapshotSource,
  resolvePiiHashSecret,
  resolveSupabaseAuthConfig,
  validateEnv,
  webEnvSchema,
} from '../src/index.js';

const LOCAL = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://hunchlabs:hunchlabs@localhost:5432/hunchlabs',
  ENCRYPTION_KEY: 'x'.repeat(32),
  AUTH_DEV_JWKS_FILE: '/tmp/jwks.json',
};

describe('apiEnvSchema', () => {
  it('boots locally with mocks and dev JWKS', () => {
    const env = validateEnv(apiEnvSchema, LOCAL);
    expect(env.PAYMENT_PROVIDER).toBe('mock');
    expect(env.SMS_PROVIDER).toBe('mock');
    expect(env.KYC_PROVIDER).toBe('mock');
    expect(env.SUPABASE_JWT_ALGORITHMS).toEqual(['ES256']);
    expect(env.PLATFORM_COMMISSION_BPS).toBe(600);
    expect(env.SELLER_CAP_NEW_MINOR).toBe(15_000_000n);
    expect(resolveAuthSnapshotSource(env)).toBe('jwt_claims');
  });

  it('treats blank values as unset', () => {
    expect(compactEnv({ A: '', B: ' ', C: 'x' })).toEqual({ C: 'x' });
    expect(validateEnv(apiEnvSchema, { ...LOCAL, SUPABASE_URL: '' }).SUPABASE_URL).toBeUndefined();
  });

  it('never accepts symmetric or none JWT algorithms', () => {
    expect(() => validateEnv(apiEnvSchema, { ...LOCAL, SUPABASE_JWT_ALGORITHMS: 'HS256' })).toThrow(/SUPABASE_JWT_ALGORITHMS/);
    expect(() => validateEnv(apiEnvSchema, { ...LOCAL, SUPABASE_JWT_ALGORITHMS: 'ES256,none' })).toThrow();
    expect(validateEnv(apiEnvSchema, { ...LOCAL, SUPABASE_JWT_ALGORITHMS: 'ES256, RS256' }).SUPABASE_JWT_ALGORITHMS).toEqual([
      'ES256',
      'RS256',
    ]);
  });

  it('requires a key source', () => {
    const { AUTH_DEV_JWKS_FILE: _ignored, ...withoutJwks } = LOCAL;
    expect(() => validateEnv(apiEnvSchema, withoutJwks)).toThrow(/SUPABASE_URL/);
  });

  it('refuses dev shortcuts in production', () => {
    expect(() => validateEnv(apiEnvSchema, { ...LOCAL, NODE_ENV: 'production' })).toThrow(/AUTH_DEV_JWKS_FILE/);
    const production = validateEnv(apiEnvSchema, {
      NODE_ENV: 'production',
      DATABASE_URL: LOCAL.DATABASE_URL,
      ENCRYPTION_KEY: LOCAL.ENCRYPTION_KEY,
      SUPABASE_URL: 'https://abc.supabase.co',
      ALLOWED_ORIGINS: 'https://hunchlabs.in,https://admin.hunchlabs.in',
    });
    expect(resolveAuthSnapshotSource(production)).toBe('supabase_db');
    expect(resolvePiiHashSecret(production)).toBeNull();
    expect(resolveSupabaseAuthConfig(production)).toEqual({
      jwksUrl: 'https://abc.supabase.co/auth/v1/.well-known/jwks.json',
      issuer: 'https://abc.supabase.co/auth/v1',
      audience: 'authenticated',
      algorithms: ['ES256'],
      devJwksFile: null,
    });
    expect(() =>
      validateEnv(apiEnvSchema, { ...LOCAL, NODE_ENV: 'production', APP_ENV: 'staging', AUTH_DEV_JWKS_FILE: undefined, SUPABASE_URL: 'https://abc.supabase.co', ALLOWED_ORIGINS: 'https://x.example', AUTH_SNAPSHOT_SOURCE: 'jwt_claims' }),
    ).toThrow(/AUTH_SNAPSHOT_SOURCE/);
  });

  it('treats APP_ENV as the hosted/non-hosted switch and NODE_ENV as the fallback', () => {
    expect(isHostedEnvironment({ NODE_ENV: 'production', APP_ENV: 'staging' })).toBe(true);
    expect(isHostedEnvironment({ NODE_ENV: 'production', APP_ENV: 'local' })).toBe(false);
    expect(isHostedEnvironment({ NODE_ENV: 'production', APP_ENV: 'ci' })).toBe(false);
    expect(isHostedEnvironment({ NODE_ENV: 'production' })).toBe(true);
    expect(isHostedEnvironment({ NODE_ENV: 'development' })).toBe(false);
    // Production image run locally with the dev JWKS file.
    const local = validateEnv(apiEnvSchema, { ...LOCAL, NODE_ENV: 'production', APP_ENV: 'local' });
    expect(resolveAuthSnapshotSource(local)).toBe('jwt_claims');
  });

  it('allows supabase_api only outside hosted envs, with the Supabase URL and secret key', () => {
    const localStack = { ...LOCAL, AUTH_DEV_JWKS_FILE: undefined, SUPABASE_URL: 'http://127.0.0.1:55321', AUTH_SNAPSHOT_SOURCE: 'supabase_api' };
    expect(() => validateEnv(apiEnvSchema, localStack)).toThrow(/SUPABASE_SECRET_KEY/);
    const env = validateEnv(apiEnvSchema, { ...localStack, SUPABASE_SECRET_KEY: 'sb_secret_local' });
    expect(resolveAuthSnapshotSource(env)).toBe('supabase_api');
    expect(() =>
      validateEnv(apiEnvSchema, {
        ...localStack,
        SUPABASE_SECRET_KEY: 'sb_secret_x',
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        SUPABASE_URL: 'https://abc.supabase.co',
        ALLOWED_ORIGINS: 'https://x.example',
      }),
    ).toThrow(/supabase_api is not allowed/);
  });

  it('derives CORS origins from web + admin', () => {
    const env = validateEnv(apiEnvSchema, LOCAL);
    expect(resolveAllowedOrigins(env)).toEqual(['http://localhost:3000', 'http://localhost:3001']);
    expect(
      resolveAllowedOrigins(validateEnv(apiEnvSchema, { ...LOCAL, ALLOWED_ORIGINS: 'https://a.example/, https://b.example' })),
    ).toEqual(['https://a.example', 'https://b.example']);
  });
});

describe('webEnvSchema', () => {
  it('has no server secrets', () => {
    const keys = Object.keys(webEnvSchema.shape);
    expect(keys.filter((key) => /SECRET|PRIVATE|SERVICE_ROLE|DATABASE/.test(key))).toEqual([]);
  });
});
