import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export function hmacSha256Hex(secret: string | Uint8Array, data: string | Uint8Array): string {
  return createHmac('sha256', secret).update(data).digest('hex');
}

/** Constant-time comparison of two hex/ASCII strings (false on length mismatch). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Dedicated sub-key of ENCRYPTION_KEY (HKDF-SHA256), so one master secret never encrypts two kinds of data. */
export function deriveKey(masterKey: string, info: string, length = 32): Buffer {
  return Buffer.from(hkdfSync('sha256', masterKey, 'hunchlabs', info, length));
}

const PAYLOAD_VERSION = 1;

/**
 * AES-256-GCM for stored webhook payloads (`payment_events.payload_encrypted`) and other money
 * secrets. Layout: version (1 byte) ‖ IV (12) ‖ tag (16) ‖ ciphertext. The API (writer) and
 * the worker (reader) derive the same key from ENCRYPTION_KEY.
 */
export class PayloadCipher {
  private readonly key: Buffer;

  constructor(masterKey: string, info = 'hunchlabs/payment-events/v1') {
    if (masterKey.length < 32) throw new Error('ENCRYPTION_KEY must be at least 32 characters');
    this.key = deriveKey(masterKey, info);
  }

  encrypt(plaintext: string | Uint8Array): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(typeof plaintext === 'string' ? Buffer.from(plaintext, 'utf8') : plaintext), cipher.final()]);
    return Buffer.concat([Buffer.from([PAYLOAD_VERSION]), iv, cipher.getAuthTag(), body]);
  }

  decrypt(payload: Uint8Array): Buffer {
    const buffer = Buffer.from(payload);
    if (buffer.length < 29 || buffer[0] !== PAYLOAD_VERSION) throw new Error('Unsupported encrypted payload');
    const iv = buffer.subarray(1, 13);
    const tag = buffer.subarray(13, 29);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(buffer.subarray(29)), decipher.final()]);
  }

  decryptText(payload: Uint8Array): string {
    return this.decrypt(payload).toString('utf8');
  }
}

/** Keyed hash for instrument fingerprints and address/contact matching (no raw PII stored). */
export class FingerprintHasher {
  private readonly key: Buffer;

  constructor(masterKey: string) {
    this.key = deriveKey(masterKey, 'hunchlabs/money-fingerprint/v1');
  }

  hash(value: string): string {
    return hmacSha256Hex(this.key, value.trim().toLowerCase());
  }
}

/**
 * Short-lived signed tokens (manifest export download links). `payload` is opaque to callers;
 * the token is `base64url(json).hexHmac` with an `exp` (epoch seconds) inside the JSON.
 */
export class SignedTokenIssuer {
  private readonly key: Buffer;

  constructor(masterKey: string, info = 'hunchlabs/money-download-token/v1') {
    this.key = deriveKey(masterKey, info);
  }

  issue(payload: Record<string, string | number>, ttlSeconds: number, now = new Date()): { token: string; expiresAt: Date } {
    const exp = Math.floor(now.getTime() / 1000) + ttlSeconds;
    const body = Buffer.from(JSON.stringify({ ...payload, exp }), 'utf8').toString('base64url');
    return { token: `${body}.${hmacSha256Hex(this.key, body)}`, expiresAt: new Date(exp * 1000) };
  }

  verify(token: string, now = new Date()): Record<string, string | number> | null {
    const [body, signature] = token.split('.');
    if (!body || !signature || !safeEqual(signature, hmacSha256Hex(this.key, body))) return null;
    try {
      const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, string | number>;
      if (typeof parsed.exp !== 'number' || parsed.exp * 1000 < now.getTime()) return null;
      return parsed;
    } catch {
      return null;
    }
  }
}

/**
 * Read-only counterpart of the seller module's field encryption (Plan 02 §8.5: AES-256-GCM,
 * HKDF-SHA256 info `hunchlabs/field-encryption/v1`, layout `version | iv | tag | ct`, AAD per
 * field). Used only to hand the payout bank account to the payment provider when creating the
 * Route linked account; the plaintext is never stored or logged.
 */
export class FieldDecryptor {
  private readonly key: Buffer;

  constructor(masterKey: string) {
    this.key = deriveKey(masterKey, 'hunchlabs/field-encryption/v1');
  }

  decrypt(blob: Uint8Array, associatedData: string): string {
    const buffer = Buffer.from(blob);
    if (buffer.length < 1 + 12 + 16 || buffer[0] !== 1) throw new Error('Unsupported field ciphertext');
    const decipher = createDecipheriv('aes-256-gcm', this.key, buffer.subarray(1, 13));
    if (associatedData) decipher.setAAD(Buffer.from(associatedData, 'utf8'));
    decipher.setAuthTag(buffer.subarray(13, 29));
    return Buffer.concat([decipher.update(buffer.subarray(29)), decipher.final()]).toString('utf8');
  }
}
