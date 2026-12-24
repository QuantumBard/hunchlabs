import { createHmac, hkdfSync } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { type ApiEnv, resolvePiiHashSecret } from '@hunchlabs/config';

import { API_ENV } from '../../config/api-config.module';

/**
 * Keyed HMAC-SHA256 for contacts, IPs and user agents stored as evidence (no raw PII).
 * Key = PII_HASH_SECRET, or a dedicated HKDF-SHA256 derivation of ENCRYPTION_KEY.
 */
@Injectable()
export class PiiHasher {
  private readonly key: Buffer;

  constructor(@Inject(API_ENV) env: Pick<ApiEnv, 'PII_HASH_SECRET' | 'ENCRYPTION_KEY'>) {
    const explicit = resolvePiiHashSecret(env);
    this.key = explicit
      ? Buffer.from(explicit, 'utf8')
      : Buffer.from(hkdfSync('sha256', env.ENCRYPTION_KEY, 'hunchlabs', 'hunchlabs/pii-hash/v1', 32));
  }

  hash(value: string): string {
    return createHmac('sha256', this.key).update(value.trim().toLowerCase()).digest('hex');
  }

  hashOptional(value: string | null | undefined): string | null {
    return value ? this.hash(value) : null;
  }
}
