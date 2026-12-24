import type { MoneyProviderSettings } from '../config.js';
import { MockPaymentProvider } from './mock.js';
import type { PaymentProviderPort } from './port.js';
import { RazorpayRouteProvider } from './razorpay.js';

/**
 * Builds the configured payment provider. The mock is refused in hosted environments; PayU and
 * Cashfree are seams only (Plan 02 §6.2a) and refuse to start until an adapter exists.
 */
export function createPaymentProvider(settings: MoneyProviderSettings, options: { fetch?: typeof fetch; now?: () => Date } = {}): PaymentProviderPort {
  const { keyId, keySecret, webhookSecret } = settings;
  if (!keyId || !keySecret || !webhookSecret) {
    throw new Error(`PAYMENT_PROVIDER=${settings.provider} needs PAYMENT_PROVIDER_KEY_ID, PAYMENT_PROVIDER_KEY_SECRET and PAYMENT_WEBHOOK_SECRET`);
  }
  switch (settings.provider) {
    case 'mock':
      if (settings.hosted) throw new Error('The mock payment provider cannot run in a hosted environment');
      return new MockPaymentProvider({ keyId, keySecret, webhookSecret, ...(options.now ? { now: options.now } : {}) });
    case 'razorpay':
      return new RazorpayRouteProvider({ keyId, keySecret, webhookSecret, ...(options.fetch ? { fetch: options.fetch } : {}) });
    case 'payu':
    case 'cashfree':
      throw new Error(`PAYMENT_PROVIDER=${settings.provider} has no adapter yet (fallback seam only, Plan 02 §6.2a)`);
    default: {
      const exhaustive: never = settings.provider;
      throw new Error(`Unknown payment provider ${String(exhaustive)}`);
    }
  }
}
