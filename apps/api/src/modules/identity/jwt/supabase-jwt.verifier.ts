import { readFileSync } from 'node:fs';

import type { AllowedJwtAlgorithm, SupabaseAuthConfig } from '@hunchlabs/config';
import {
  createLocalJWKSet,
  createRemoteJWKSet,
  errors as joseErrors,
  type JSONWebKeySet,
  type JWTPayload,
  jwtVerify,
  type JWTVerifyGetKey,
} from 'jose';

/** Normalised, verified Supabase access token (Plan 01 §6.2/§6.3). */
export interface VerifiedAccessToken {
  sub: string;
  sessionId: string | null;
  aal: 'aal1' | 'aal2';
  amr: ReadonlyArray<{ method: string; timestamp: number }>;
  email: string | null;
  /** E.164 (`+91…`); Supabase emits digits without the plus. */
  phone: string | null;
  /** `app_metadata.provider` (server-controlled): phone | email | google. */
  provider: string | null;
  issuedAt: number;
  expiresAt: number;
  /** Development-only verification facts (see dev-token script); ignored unless AUTH_SNAPSHOT_SOURCE=jwt_claims. */
  dev: { emailVerified: boolean; phoneVerified: boolean; mfaEnrolled: boolean } | null;
}

export type TokenRejectionReason =
  | 'MALFORMED'
  | 'BAD_SIGNATURE'
  | 'UNKNOWN_KEY'
  | 'EXPIRED'
  | 'NOT_YET_VALID'
  | 'CLAIM_MISMATCH'
  | 'ALGORITHM_NOT_ALLOWED'
  | 'NOT_AUTHENTICATED_ROLE'
  | 'ANONYMOUS'
  | 'KEYS_UNAVAILABLE';

export class TokenVerificationError extends Error {
  constructor(
    readonly reason: TokenRejectionReason,
    message: string,
  ) {
    super(message);
    this.name = 'TokenVerificationError';
  }
}

export interface SupabaseJwtVerifierOptions {
  issuer: string;
  audience: string;
  algorithms: readonly AllowedJwtAlgorithm[];
  /** Key source: a JWKS resolver (remote, local file or injected in tests). */
  getKey: JWTVerifyGetKey;
  clockToleranceSec?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Remote JWKS with Plan 01 §6.2 caching: keys cached for 10 minutes; a token with an unknown `kid`
 * (key rotation) forces one immediate refetch, at most once per cooldown (30 s) so random kids
 * cannot be used to hammer the JWKS endpoint.
 */
export function remoteJwksResolver(
  jwksUrl: string,
  options: { cooldownMs?: number; cacheMaxAgeMs?: number; timeoutMs?: number } = {},
): JWTVerifyGetKey {
  const cooldownMs = options.cooldownMs ?? 30_000;
  const jwks = createRemoteJWKSet(new URL(jwksUrl), {
    cooldownDuration: cooldownMs,
    cacheMaxAge: options.cacheMaxAgeMs ?? 10 * 60_000,
    timeoutDuration: options.timeoutMs ?? 5_000,
  });
  let lastForcedRefetchAt = Number.NEGATIVE_INFINITY;

  return async (protectedHeader, token) => {
    try {
      return await jwks(protectedHeader, token);
    } catch (error) {
      if (!(error instanceof joseErrors.JWKSNoMatchingKey)) throw error;
      const now = Date.now();
      if (now - lastForcedRefetchAt < cooldownMs) throw error;
      lastForcedRefetchAt = now;
      await jwks.reload();
      return jwks(protectedHeader, token);
    }
  };
}

/** Local JWKS file (development and tests only; refused in staging/production by env validation). */
export function fileJwksResolver(path: string): JWTVerifyGetKey {
  const jwks = JSON.parse(readFileSync(path, 'utf8')) as JSONWebKeySet;
  return createLocalJWKSet(jwks);
}

/** Issuer of locally minted dev/test tokens (AUTH_DEV_JWKS_FILE mode). */
export const DEV_JWT_ISSUER = 'hunchlabs-dev-auth';

export function verifierOptionsFromConfig(config: SupabaseAuthConfig): SupabaseJwtVerifierOptions {
  if (config.devJwksFile) {
    // Dev-file mode never contacts a remote JWKS and ignores SUPABASE_URL-derived issuers (a
    // local .env may point at an unrelated project); tokens come from scripts/dev-token.ts.
    return {
      issuer: DEV_JWT_ISSUER,
      audience: config.audience,
      algorithms: config.algorithms,
      getKey: fileJwksResolver(config.devJwksFile),
    };
  }
  if (!config.jwksUrl || !config.issuer) {
    throw new Error('Supabase JWT verification needs SUPABASE_URL (or SUPABASE_JWKS_URL + SUPABASE_JWT_ISSUER)');
  }
  return {
    issuer: config.issuer,
    audience: config.audience,
    algorithms: config.algorithms,
    getKey: remoteJwksResolver(config.jwksUrl),
  };
}

function normalisePhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const digits = value.replace(/[^\d+]/g, '');
  const e164 = digits.startsWith('+') ? digits : `+${digits}`;
  return /^\+[1-9]\d{6,14}$/.test(e164) ? e164 : null;
}

function normaliseEmail(value: unknown): string | null {
  return typeof value === 'string' && value.includes('@') ? value.trim().toLowerCase() : null;
}

function parseAmr(value: unknown): Array<{ method: string; timestamp: number }> {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is { method: string; timestamp: number } =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as { method?: unknown }).method === 'string' &&
        typeof (entry as { timestamp?: unknown }).timestamp === 'number',
    )
    .map((entry) => ({ method: entry.method, timestamp: entry.timestamp }))
    .sort((a, b) => b.timestamp - a.timestamp);
}

function parseDevClaims(value: unknown): VerifiedAccessToken['dev'] {
  if (typeof value !== 'object' || value === null) return null;
  const dev = value as Record<string, unknown>;
  return {
    emailVerified: dev.email_verified === true,
    phoneVerified: dev.phone_verified === true,
    mfaEnrolled: dev.mfa_enrolled === true,
  };
}

/**
 * Verifies Supabase Auth access tokens against the project's JWKS (asymmetric keys only).
 * Rejects: symmetric/`none` algorithms, wrong issuer/audience, expired tokens, `role` other than
 * `authenticated`, and anonymous users.
 */
export class SupabaseJwtVerifier {
  constructor(private readonly options: SupabaseJwtVerifierOptions) {}

  async verify(token: string): Promise<VerifiedAccessToken> {
    if (token.split('.').length !== 3) throw new TokenVerificationError('MALFORMED', 'Malformed access token');

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, this.options.getKey, {
        issuer: this.options.issuer,
        audience: this.options.audience,
        algorithms: [...this.options.algorithms],
        clockTolerance: this.options.clockToleranceSec ?? 30,
        requiredClaims: ['sub', 'exp', 'iat'],
      }));
    } catch (error) {
      throw this.mapError(error);
    }

    if (payload.role !== 'authenticated') {
      throw new TokenVerificationError('NOT_AUTHENTICATED_ROLE', 'Token role is not "authenticated"');
    }
    if (payload.is_anonymous === true) {
      throw new TokenVerificationError('ANONYMOUS', 'Anonymous sessions cannot call the API');
    }
    if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) {
      throw new TokenVerificationError('CLAIM_MISMATCH', 'Token subject is not a user id');
    }

    const appMetadata = (payload.app_metadata ?? null) as { provider?: unknown } | null;
    return {
      sub: payload.sub.toLowerCase(),
      sessionId: typeof payload.session_id === 'string' ? payload.session_id : null,
      aal: payload.aal === 'aal2' ? 'aal2' : 'aal1',
      amr: parseAmr(payload.amr),
      email: normaliseEmail(payload.email),
      phone: normalisePhone(payload.phone),
      provider: typeof appMetadata?.provider === 'string' ? appMetadata.provider : null,
      issuedAt: payload.iat as number,
      expiresAt: payload.exp as number,
      dev: parseDevClaims(payload.hl_dev),
    };
  }

  private mapError(error: unknown): TokenVerificationError {
    if (error instanceof TokenVerificationError) return error;
    if (error instanceof joseErrors.JWTExpired) return new TokenVerificationError('EXPIRED', 'Access token expired');
    if (error instanceof joseErrors.JWTClaimValidationFailed) {
      return error.claim === 'nbf'
        ? new TokenVerificationError('NOT_YET_VALID', 'Access token not yet valid')
        : new TokenVerificationError('CLAIM_MISMATCH', `Access token claim "${error.claim}" is invalid`);
    }
    if (error instanceof joseErrors.JOSEAlgNotAllowed) {
      return new TokenVerificationError('ALGORITHM_NOT_ALLOWED', 'Token algorithm is not allowed');
    }
    if (error instanceof joseErrors.JWKSNoMatchingKey) return new TokenVerificationError('UNKNOWN_KEY', 'Signing key not found');
    if (error instanceof joseErrors.JWSSignatureVerificationFailed) {
      return new TokenVerificationError('BAD_SIGNATURE', 'Token signature is invalid');
    }
    if (error instanceof joseErrors.JWKSTimeout || error instanceof joseErrors.JWKSInvalid) {
      return new TokenVerificationError('KEYS_UNAVAILABLE', 'Signing keys are unavailable');
    }
    if (error instanceof joseErrors.JOSEError) return new TokenVerificationError('MALFORMED', error.message);
    return new TokenVerificationError('KEYS_UNAVAILABLE', 'Token could not be verified');
  }
}
