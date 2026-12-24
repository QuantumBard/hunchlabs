import { describe, expect, it } from 'vitest';

import { Msg91SmsProvider } from '../../../src/modules/identity/sms/msg91-sms.provider';
import { SmsProviderError } from '../../../src/modules/identity/sms/sms-provider.port';

const config = { authKey: 'test-auth-key', templateId: 'tmpl_otp', dltTemplateId: '1207000000000000001', timeoutMs: 50 };

function reply(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

async function failure(promise: Promise<unknown>): Promise<SmsProviderError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SmsProviderError) return error;
    throw error;
  }
  throw new Error('expected a provider error');
}

const send = (provider: Msg91SmsProvider) => provider.sendOtp({ phoneE164: '+919876543210', otp: '482913', idempotencyKey: 'msg_1' });

describe('MSG91 adapter (mocked fetch; never called for real)', () => {
  it('posts the Flow API request with the auth key header and digits-only mobile', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const provider = new Msg91SmsProvider(config, async (url, init) => {
      calls.push({ url, init });
      return reply(200, { type: 'success', message: '3763646c3058373530393' });
    });
    await expect(send(provider)).resolves.toEqual({ providerMessageId: '3763646c3058373530393' });
    expect(calls[0]?.url).toBe('https://control.msg91.com/api/v5/flow');
    expect((calls[0]?.init.headers as Record<string, string>).authkey).toBe('test-auth-key');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      template_id: 'tmpl_otp',
      short_url: '0',
      recipients: [{ mobiles: '919876543210', otp: '482913' }],
    });
  });

  it('treats 5xx, 429 and network failures as retryable', async () => {
    expect((await failure(send(new Msg91SmsProvider(config, async () => reply(502, {}))))).retryable).toBe(true);
    expect((await failure(send(new Msg91SmsProvider(config, async () => reply(429, {}))))).retryable).toBe(true);
    const network = new Msg91SmsProvider(config, async () => {
      throw new TypeError('fetch failed');
    });
    expect((await failure(send(network))).retryable).toBe(true);
  });

  it('times out slow responses as retryable', async () => {
    const slow = new Msg91SmsProvider(config, (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }),
    );
    const error = await failure(send(slow));
    expect(error.retryable).toBe(true);
    expect(error.message).toMatch(/timed out/);
  });

  it('treats 4xx and MSG91 error replies as final', async () => {
    const rejected = await failure(send(new Msg91SmsProvider(config, async () => reply(200, { type: 'error', message: 'Invalid template' }))));
    expect(rejected.retryable).toBe(false);
    expect((await failure(send(new Msg91SmsProvider(config, async () => reply(401, { type: 'error' }))))).retryable).toBe(false);
  });

  it('refuses to start without the DLT template id', () => {
    expect(() => new Msg91SmsProvider({ ...config, dltTemplateId: '' })).toThrow(/MSG91_DLT_TEMPLATE_ID/);
  });
});
