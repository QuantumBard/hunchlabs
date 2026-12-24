import type { MoneyContext } from '../context.js';
import { sha256Hex } from '../crypto.js';
import { isUniqueViolation } from '../db.js';
import { MoneyError } from '../errors.js';

export interface WebhookIntakeResult {
  status: 'ACCEPTED' | 'DUPLICATE';
  paymentEventId: string | null;
  eventType: string | null;
}

/**
 * Webhook inbox (Plan 02 §6.8, §11.7): verify the HMAC over the raw body (and the timestamp
 * window where the provider sends one), then store the event encrypted and deduplicated on
 * (provider, provider event id). Processing is asynchronous (worker sweep), so the endpoint
 * answers fast and a provider retry of the same event is a no-op. Invalid signatures are never
 * stored.
 */
export async function receiveWebhook(
  ctx: MoneyContext,
  input: { provider: string; rawBody: Buffer | undefined; headers: Readonly<Record<string, string | string[] | undefined>> },
): Promise<WebhookIntakeResult> {
  if (input.provider !== ctx.provider.name) throw new MoneyError('NOT_FOUND', 404, 'Unknown payment provider.');
  if (!input.rawBody || input.rawBody.length === 0) throw new MoneyError('VALIDATION_ERROR', 400, 'Empty webhook body.');
  if (input.rawBody.length > 512 * 1024) throw new MoneyError('VALIDATION_ERROR', 413, 'Webhook body too large.');
  const verification = ctx.provider.verifyWebhook({ rawBody: input.rawBody, headers: input.headers, now: ctx.now() });
  if (!verification.valid || !verification.eventId) {
    ctx.logger.warn('payment webhook rejected', { provider: input.provider, reason: verification.reason ?? 'INVALID' });
    throw new MoneyError('UNAUTHORIZED', 401, 'Invalid webhook signature.');
  }
  try {
    const row = await ctx.db.paymentEvent.create({
      data: {
        provider: ctx.provider.name,
        providerEventId: verification.eventId.slice(0, 128),
        eventType: (verification.eventType ?? 'unknown').slice(0, 64),
        payloadHash: sha256Hex(input.rawBody),
        payloadEncrypted: new Uint8Array(ctx.cipher.encrypt(input.rawBody)),
        signatureValid: true,
        status: 'RECEIVED',
      },
      select: { id: true },
    });
    return { status: 'ACCEPTED', paymentEventId: row.id, eventType: verification.eventType };
  } catch (error) {
    if (isUniqueViolation(error)) return { status: 'DUPLICATE', paymentEventId: null, eventType: verification.eventType };
    throw error;
  }
}
