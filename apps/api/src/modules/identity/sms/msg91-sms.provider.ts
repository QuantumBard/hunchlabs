import { SmsProviderError, type SmsProviderPort } from './sms-provider.port';

export interface Msg91Config {
  authKey: string;
  /** MSG91 flow/template id of the registered OTP template (`MSG91_OTP_TEMPLATE_ID`). */
  templateId: string;
  /**
   * TRAI DLT content-template id (`MSG91_DLT_TEMPLATE_ID`). MSG91 binds it to the template in its
   * panel; it is required here so no environment can go live with an unregistered template.
   */
  dltTemplateId: string;
  /** DLT header (sender id); informational, the template carries it. */
  senderId?: string | undefined;
  timeoutMs: number;
  baseUrl?: string;
}

type FetchLike = (input: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json' | 'text'>>;

/**
 * MSG91 Flow API adapter (Plan 01 K-3, §3.1 step 4). Written against the documented
 * `POST /api/v5/flow` contract; never called from tests or local runs (`SMS_PROVIDER=mock`).
 * Timeouts, network errors and 5xx are retryable (→ hook 503 + retry-after); 4xx and MSG91
 * `type: "error"` replies are not.
 */
export class Msg91SmsProvider implements SmsProviderPort {
  readonly name = 'msg91' as const;
  private readonly baseUrl: string;

  constructor(
    private readonly config: Msg91Config,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {
    if (!config.authKey || !config.templateId || !config.dltTemplateId) {
      throw new Error('MSG91 requires MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID and MSG91_DLT_TEMPLATE_ID');
    }
    this.baseUrl = (config.baseUrl ?? 'https://control.msg91.com').replace(/\/+$/, '');
  }

  async sendOtp(input: { phoneE164: string; otp: string; idempotencyKey: string }): Promise<{ providerMessageId: string }> {
    const mobile = input.phoneE164.replace(/^\+/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/v5/flow`, {
        method: 'POST',
        headers: { authkey: this.config.authKey, accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ template_id: this.config.templateId, short_url: '0', recipients: [{ mobiles: mobile, otp: input.otp }] }),
        signal: controller.signal,
      });
    } catch (error) {
      const aborted = (error as { name?: string }).name === 'AbortError';
      throw new SmsProviderError(aborted ? 'MSG91 request timed out' : 'MSG91 request failed', true);
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 500) throw new SmsProviderError(`MSG91 responded ${response.status}`, true, response.status);
    if (response.status === 429) throw new SmsProviderError('MSG91 rate limited the request', true, 429);

    let body: { type?: unknown; message?: unknown } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      body = {};
    }
    if (!response.ok || body.type !== 'success') {
      const message = typeof body.message === 'string' ? body.message.slice(0, 200) : `status ${response.status}`;
      throw new SmsProviderError(`MSG91 rejected the message: ${message}`, false, response.status);
    }
    return { providerMessageId: typeof body.message === 'string' ? body.message.slice(0, 120) : `msg91_${input.idempotencyKey}` };
  }
}
