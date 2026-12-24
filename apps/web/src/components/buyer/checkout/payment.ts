import type { CheckoutPayment, ProviderPaymentResult } from '@hunchlabs/api-client';

/**
 * Provider checkout launchers. Locally `PAYMENT_PROVIDER=mock`, so the mock adapter is used and no
 * provider script is ever loaded. Razorpay Checkout is wired for hosted environments only.
 */

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: (response: unknown) => void): void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('No document'));
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing?.dataset.loaded === 'true') {
      resolve();
      return;
    }
    const script = existing ?? document.createElement('script');
    script.src = src;
    script.async = true;
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true';
      resolve();
    });
    script.addEventListener('error', () => reject(new Error('The payment window could not be loaded.')));
    if (!existing) document.head.appendChild(script);
  });
}

export type ProviderOutcome =
  | { kind: 'paid'; result: ProviderPaymentResult }
  | { kind: 'dismissed' }
  | { kind: 'failed'; message: string };

/** Opens Razorpay Checkout (UPI first) for the order the API created. */
export async function openRazorpayCheckout(payment: CheckoutPayment): Promise<ProviderOutcome> {
  await loadScript(RAZORPAY_SCRIPT);
  const Razorpay = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
  if (!Razorpay || !payment.keyId) return { kind: 'failed', message: 'The payment window is not available right now.' };
  return new Promise<ProviderOutcome>((resolve) => {
    const instance = new Razorpay({
      key: payment.keyId,
      order_id: payment.providerOrderId,
      amount: payment.amountMinor,
      currency: payment.currency,
      name: 'HunchLabs',
      description: payment.description ?? 'Pre-order',
      prefill: payment.prefill.contactE164 ? { contact: payment.prefill.contactE164 } : {},
      config: { display: { preferences: { show_default_blocks: true }, sequence: ['block.upi'] } },
      handler: (response: RazorpayResponse) =>
        resolve({
          kind: 'paid',
          result: {
            providerOrderId: response.razorpay_order_id,
            providerPaymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          },
        }),
      modal: { ondismiss: () => resolve({ kind: 'dismissed' }) },
    });
    instance.on('payment.failed', () => resolve({ kind: 'failed', message: 'The payment did not go through.' }));
    instance.open();
  });
}
