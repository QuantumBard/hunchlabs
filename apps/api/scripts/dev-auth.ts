/**
 * Local/test token minting (never used in hosted environments: env validation refuses
 * AUTH_DEV_JWKS_FILE there). Tokens mimic Supabase Auth access tokens (ES256, `aud =
 * authenticated`, `role`, `aal`, `amr`, `session_id`) plus an `hl_dev` claim carrying the
 * verification facts that `AUTH_SNAPSHOT_SOURCE=jwt_claims` trusts.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { exportJWK, generateKeyPair, importJWK, type JWK, SignJWT } from 'jose';

import { DEV_JWT_ISSUER } from '../src/modules/identity/jwt/supabase-jwt.verifier';

export interface DevKeyPair {
  kid: string;
  privateJwk: JWK;
  publicJwk: JWK;
}

export async function generateDevKeyPair(kid = `dev-${randomUUID().slice(0, 8)}`): Promise<DevKeyPair> {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
  const privateJwk = { ...(await exportJWK(privateKey)), kid, alg: 'ES256', use: 'sig' };
  const publicJwk = { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' };
  return { kid, privateJwk, publicJwk };
}

/** Writes `jwks.json` (public, for AUTH_DEV_JWKS_FILE) and `private.jwk.json` into `dir`. */
export function writeDevKeys(dir: string, keys: DevKeyPair): { jwksFile: string; privateFile: string } {
  mkdirSync(dir, { recursive: true });
  const gitignore = join(dir, '.gitignore');
  if (!existsSync(gitignore)) writeFileSync(gitignore, '*\n');
  const jwksFile = join(dir, 'jwks.json');
  const privateFile = join(dir, 'private.jwk.json');
  writeFileSync(jwksFile, `${JSON.stringify({ keys: [keys.publicJwk] }, null, 2)}\n`);
  writeFileSync(privateFile, `${JSON.stringify(keys.privateJwk, null, 2)}\n`, { mode: 0o600 });
  return { jwksFile, privateFile };
}

export async function loadOrCreateDevKeys(dir: string): Promise<DevKeyPair & { jwksFile: string }> {
  const privateFile = join(dir, 'private.jwk.json');
  const jwksFile = join(dir, 'jwks.json');
  if (existsSync(privateFile) && existsSync(jwksFile)) {
    const privateJwk = JSON.parse(readFileSync(privateFile, 'utf8')) as JWK;
    const publicJwk = (JSON.parse(readFileSync(jwksFile, 'utf8')) as { keys: JWK[] }).keys[0]!;
    return { kid: privateJwk.kid!, privateJwk, publicJwk, jwksFile };
  }
  const keys = await generateDevKeyPair();
  writeDevKeys(dir, keys);
  return { ...keys, jwksFile };
}

export interface DevTokenClaims {
  sub: string;
  email?: string | null;
  phone?: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  /** Has a verified TOTP factor (MFA enrolled). */
  mfaEnrolled?: boolean;
  aal?: 'aal1' | 'aal2';
  /** Seconds ago of the primary sign-in (default 0 = just now). */
  signedInSecondsAgo?: number;
  /** Seconds ago of the TOTP verification (aal2 only; default 0). */
  totpSecondsAgo?: number;
  provider?: 'phone' | 'email' | 'google';
  sessionId?: string;
  ttlSec?: number;
  issuer?: string;
  audience?: string;
  role?: string;
  isAnonymous?: boolean;
  extra?: Record<string, unknown>;
}

export async function mintDevToken(privateJwk: JWK, claims: DevTokenClaims): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const aal = claims.aal ?? 'aal1';
  const provider = claims.provider ?? (claims.phone ? 'phone' : 'email');
  const primaryMethod = provider === 'google' ? 'oauth' : 'otp';
  const amr: Array<{ method: string; timestamp: number }> = [
    { method: primaryMethod, timestamp: now - (claims.signedInSecondsAgo ?? 0) },
  ];
  if (aal === 'aal2') amr.unshift({ method: 'totp', timestamp: now - (claims.totpSecondsAgo ?? 0) });
  const key = await importJWK(privateJwk, 'ES256');

  return new SignJWT({
    email: claims.email ?? '',
    phone: claims.phone ? claims.phone.replace(/^\+/, '') : '',
    role: claims.role ?? 'authenticated',
    aal,
    amr,
    session_id: claims.sessionId ?? randomUUID(),
    is_anonymous: claims.isAnonymous ?? false,
    app_metadata: { provider, providers: [provider] },
    user_metadata: {},
    hl_dev: {
      email_verified: claims.emailVerified ?? Boolean(claims.email),
      phone_verified: claims.phoneVerified ?? Boolean(claims.phone),
      mfa_enrolled: claims.mfaEnrolled ?? aal === 'aal2',
    },
    ...claims.extra,
  })
    .setProtectedHeader({ alg: 'ES256', kid: privateJwk.kid!, typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuer(claims.issuer ?? DEV_JWT_ISSUER)
    .setAudience(claims.audience ?? 'authenticated')
    .setIssuedAt(now)
    .setExpirationTime(now + (claims.ttlSec ?? 3600))
    .sign(key);
}
