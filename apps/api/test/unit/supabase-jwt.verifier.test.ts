import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { base64url, type JWK, SignJWT, UnsecuredJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  remoteJwksResolver,
  SupabaseJwtVerifier,
  TokenVerificationError,
} from '../../src/modules/identity/jwt/supabase-jwt.verifier';
import { type DevKeyPair, generateDevKeyPair, mintDevToken } from '../../scripts/dev-auth';

const ISSUER = 'http://127.0.0.1/auth/v1';
const USER_ID = '6f1d2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b';

/** Local JWKS endpoint that counts fetches; the served key set can change mid-test (rotation). */
class JwksServer {
  fetches = 0;
  keys: JWK[] = [];
  private server: Server | null = null;

  async start(): Promise<string> {
    this.server = createServer((request, response) => {
      this.fetches += 1;
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ keys: this.keys }));
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}/auth/v1/.well-known/jwks.json`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }
}

async function expectRejection(promise: Promise<unknown>, reason: TokenVerificationError['reason']): Promise<void> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(TokenVerificationError);
  expect((error as TokenVerificationError).reason).toBe(reason);
}

describe('SupabaseJwtVerifier', () => {
  const jwks = new JwksServer();
  let jwksUrl: string;
  let current: DevKeyPair;
  let verifier: SupabaseJwtVerifier;

  const mint = (claims: Partial<Parameters<typeof mintDevToken>[1]> = {}, key: DevKeyPair = current) =>
    mintDevToken(key.privateJwk, { sub: USER_ID, phone: '+919812345678', issuer: ISSUER, ...claims });

  beforeAll(async () => {
    jwksUrl = await jwks.start();
    current = await generateDevKeyPair('key-a');
  });

  afterAll(async () => {
    await jwks.stop();
  });

  beforeEach(() => {
    jwks.fetches = 0;
    jwks.keys = [current.publicJwk];
    // Fresh resolver per test so fetch counts are independent; 30 s cooldown as in production.
    verifier = new SupabaseJwtVerifier({
      issuer: ISSUER,
      audience: 'authenticated',
      algorithms: ['ES256'],
      getKey: remoteJwksResolver(jwksUrl, { cooldownMs: 30_000 }),
    });
  });

  it('accepts a Supabase-shaped ES256 token and normalises its claims', async () => {
    const token = await mint({ aal: 'aal2', email: 'Asha@Example.COM' });
    const verified = await verifier.verify(token);
    expect(verified.sub).toBe(USER_ID);
    expect(verified.phone).toBe('+919812345678');
    expect(verified.email).toBe('asha@example.com');
    expect(verified.aal).toBe('aal2');
    expect(verified.amr[0]?.method).toBe('totp');
    expect(verified.provider).toBe('phone');
    expect(verified.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(jwks.fetches).toBe(1);

    // Cached: a second verification does not refetch.
    await verifier.verify(await mint());
    expect(jwks.fetches).toBe(1);
  });

  it('rejects wrong issuer, wrong audience and expired tokens', async () => {
    await expectRejection(verifier.verify(await mint({ issuer: 'https://evil.example/auth/v1' })), 'CLAIM_MISMATCH');
    await expectRejection(verifier.verify(await mint({ audience: 'anon' })), 'CLAIM_MISMATCH');
    await expectRejection(verifier.verify(await mint({ ttlSec: -120 })), 'EXPIRED');
  });

  it('rejects HS256 tokens even when signed with a key the attacker controls', async () => {
    const hs256 = await new SignJWT({ role: 'authenticated', aal: 'aal1' })
      .setProtectedHeader({ alg: 'HS256', kid: 'key-a' })
      .setSubject(USER_ID)
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('legacy-supabase-jwt-secret-legacy-supabase'));
    await expectRejection(verifier.verify(hs256), 'ALGORITHM_NOT_ALLOWED');
  });

  it('rejects alg:none tokens', async () => {
    const none = new UnsecuredJWT({ role: 'authenticated', aal: 'aal1' })
      .setSubject(USER_ID)
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .encode();
    await expectRejection(verifier.verify(none), 'ALGORITHM_NOT_ALLOWED');

    // Same payload with a forged "signature" segment.
    const [header, payload] = none.split('.');
    await expectRejection(verifier.verify(`${header}.${payload}.${base64url.encode('x')}`), 'ALGORITHM_NOT_ALLOWED');
  });

  it('rejects anonymous users and non-authenticated roles', async () => {
    await expectRejection(verifier.verify(await mint({ isAnonymous: true })), 'ANONYMOUS');
    await expectRejection(verifier.verify(await mint({ role: 'anon' })), 'NOT_AUTHENTICATED_ROLE');
    await expectRejection(verifier.verify(await mint({ role: 'service_role' })), 'NOT_AUTHENTICATED_ROLE');
  });

  it('rejects a token signed by an untrusted key with the trusted kid', async () => {
    const impostor = await generateDevKeyPair('key-a');
    await expectRejection(verifier.verify(await mint({}, impostor)), 'BAD_SIGNATURE');
  });

  it('refetches the JWKS once for an unknown kid (key rotation) and then succeeds', async () => {
    await verifier.verify(await mint());
    expect(jwks.fetches).toBe(1);

    const rotated = await generateDevKeyPair('key-b');
    jwks.keys = [current.publicJwk, rotated.publicJwk];
    const verified = await verifier.verify(await mint({}, rotated));
    expect(verified.sub).toBe(USER_ID);
    expect(jwks.fetches).toBe(2);
  });

  it('does not hammer the JWKS endpoint for repeated unknown kids (cooldown)', async () => {
    await verifier.verify(await mint());
    const unknown = await generateDevKeyPair('key-unknown');
    await expectRejection(verifier.verify(await mint({}, unknown)), 'UNKNOWN_KEY');
    expect(jwks.fetches).toBe(2);
    await expectRejection(verifier.verify(await mint({}, unknown)), 'UNKNOWN_KEY');
    await expectRejection(verifier.verify(await mint({}, unknown)), 'UNKNOWN_KEY');
    expect(jwks.fetches).toBe(2);
  });

  it('rejects malformed tokens and non-uuid subjects', async () => {
    await expectRejection(verifier.verify('not-a-jwt'), 'MALFORMED');
    await expectRejection(verifier.verify(await mint({ sub: 'service-account' })), 'CLAIM_MISMATCH');
  });
});
