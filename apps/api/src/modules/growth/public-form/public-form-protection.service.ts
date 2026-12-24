import { HttpStatus, Inject, Injectable } from '@nestjs/common';

import { ApiException } from '../../../common/errors/api.exception';
import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { GROWTH_RATE_LIMITER, TURNSTILE_VERIFIER } from '../growth.tokens';
import type { RateLimiter } from './rate-limiter';
import type { TurnstileVerifier } from './turnstile';

export interface PublicFormCheck {
  /** Turnstile action and throttle namespace, e.g. `waitlist`. */
  action: string;
  turnstileToken: string;
  ip: string | null | undefined;
  /** Raw contacts; only their keyed hashes are used as throttle keys. */
  contacts: Array<string | null | undefined>;
  perIp: { limit: number; windowSec: number };
  perContact?: { limit: number; windowSec: number };
}

/**
 * Public write endpoint protection (Plan 01 §15.7): per-IP throttle, then Turnstile (when
 * configured), then a per-contact throttle on a salted hash. Errors follow Plan 01 §15.1:
 * 429 `RATE_LIMITED {retryAfterSec}` and 403 `CAPTCHA_FAILED`. Reusable by other public forms
 * (interest lists) until identity ships a shared `PublicFormGuard`.
 */
@Injectable()
export class PublicFormProtection {
  constructor(
    @Inject(TURNSTILE_VERIFIER) private readonly turnstile: TurnstileVerifier,
    @Inject(GROWTH_RATE_LIMITER) private readonly limiter: RateLimiter,
    private readonly hasher: PiiHasher,
  ) {}

  async check(input: PublicFormCheck): Promise<void> {
    const ipKey = this.hasher.hashOptional(input.ip) ?? 'unknown';
    await this.consume(`${input.action}:ip:${ipKey}`, input.perIp.limit, input.perIp.windowSec);

    const passed = await this.turnstile.verify({ token: input.turnstileToken, remoteIp: input.ip ?? null, expectedAction: input.action });
    if (!passed) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'CAPTCHA_FAILED', 'Please complete the verification and try again.');
    }

    if (input.perContact) {
      const contacts = [...new Set(input.contacts.filter((value): value is string => Boolean(value)))];
      for (const contact of contacts) {
        await this.consume(`${input.action}:contact:${this.hasher.hash(contact)}`, input.perContact.limit, input.perContact.windowSec);
      }
    }
  }

  /** Throttle a signed-in user's actions (invite redemption, referral attribution). */
  async throttleSubject(namespace: string, subjectId: string, limit: number, windowSec: number): Promise<void> {
    await this.consume(`${namespace}:subject:${subjectId}`, limit, windowSec);
  }

  private async consume(key: string, limit: number, windowSec: number): Promise<void> {
    const result = await this.limiter.consume(key, limit, windowSec);
    if (!result.allowed) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Too many attempts. Please try again later.', {
        retryAfterSec: result.retryAfterSec,
      });
    }
  }
}
