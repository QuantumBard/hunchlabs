/**
 * Cloudflare Turnstile server verification (Plan 01 §15.7). Verified only when
 * `TURNSTILE_SECRET_KEY` is configured; local dev and tests use the disabled verifier (or a
 * fake). The real adapter is written against the documented siteverify API and is never
 * exercised over the network in tests.
 */
export interface TurnstileVerification {
  token: string;
  remoteIp?: string | null;
  /** Widget `data-action`; checked when Cloudflare returns one. */
  expectedAction: string;
}

export interface TurnstileVerifier {
  readonly enabled: boolean;
  verify(input: TurnstileVerification): Promise<boolean>;
}

export class DisabledTurnstileVerifier implements TurnstileVerifier {
  readonly enabled = false;
  async verify(): Promise<boolean> {
    return true;
  }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export class CloudflareTurnstileVerifier implements TurnstileVerifier {
  readonly enabled = true;

  constructor(
    private readonly secret: string,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
    private readonly timeoutMs = 5_000,
  ) {}

  async verify(input: TurnstileVerification): Promise<boolean> {
    if (!input.token || input.token.length > 2048) return false;
    const body = new URLSearchParams({ secret: this.secret, response: input.token });
    if (input.remoteIp) body.set('remoteip', input.remoteIp);
    try {
      const response = await this.fetchImpl(TURNSTILE_SITEVERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) return false;
      const result = (await response.json()) as { success?: boolean; action?: string };
      return result.success === true && (!result.action || result.action === input.expectedAction);
    } catch {
      // Fail closed: an unverifiable token is treated as a failed challenge.
      return false;
    }
  }
}
