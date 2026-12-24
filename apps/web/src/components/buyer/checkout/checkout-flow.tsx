'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useReducer, useState } from 'react';
import type { PublicBatchDto, PublicTierDto, ShareCodeResolutionDto } from '@hunchlabs/contracts';
import { isMockPaymentProvider } from '@hunchlabs/api-client';
import { Button, CheckboxField, Input, Money, WizardSteps, type WizardStep } from '@hunchlabs/ui';
import { PhoneOtpInline } from '@/components/auth/phone-otp-inline';
import { SellerDisclosure } from '@/components/public/seller-disclosure';
import { QueryState } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useMe } from '@/hooks/use-me';
import { trackClientEvent } from '@/lib/analytics/client';
import { getBrowserApi } from '@/lib/api/browser';
import { apiErrorCode, describeApiError } from '@/lib/api/errors';
import { readAttributionInBrowser } from '@/lib/attribution';
import { preorderDeadline } from '@/lib/public-data/batch-state';
import { batchRuleSentence, dispatchSentence, holdSentence, refundSentence, returnPolicySummary } from '@/lib/public-data/claims';
import { formatIstDateRange, formatIstTime } from '@/lib/public-data/format';
import { AddressStep } from './address-step';
import { checkoutAttributionTouch } from './attribution';
import {
  canContinueFromSelect,
  canPay,
  checkoutReducer,
  estimateCart,
  initialCheckoutState,
  screenForStep,
  selectedItems,
  selectionProblems,
  serviceabilityProblem,
  type CheckoutEvent,
  type CheckoutNotice,
  type CheckoutScreen,
  type CheckoutState,
  type SelectionProblem,
} from './machine';
import { openRazorpayCheckout } from './payment';

const SCREENS: ReadonlyArray<{ id: CheckoutScreen; label: string }> = [
  { id: 'choose', label: 'Choose' },
  { id: 'details', label: 'Details' },
  { id: 'pay', label: 'Review and pay' },
];

const POLL_INTERVAL_MS = 2_000;
const POLL_ATTEMPTS = 45;

function screenSteps(current: CheckoutScreen): WizardStep[] {
  const index = SCREENS.findIndex((screen) => screen.id === current);
  return SCREENS.map((screen, i) => ({
    id: screen.id,
    label: screen.label,
    state: current === 'done' || i < index ? 'complete' : i === index ? 'current' : 'upcoming',
  }));
}

function problemText(problem: SelectionProblem, tiers: readonly PublicTierDto[]): string | null {
  const label = (tierId: string) => tiers.find((tier) => tier.id === tierId)?.label ?? 'This option';
  switch (problem.code) {
    case 'NOTHING_SELECTED':
      return null;
    case 'SOLD_OUT':
      return `${label(problem.tierId)} is sold out.`;
    case 'TIER_LIMIT':
      return `You can pre-order up to ${problem.max} of ${label(problem.tierId)}.`;
    case 'TIER_STOCK':
      return `${label(problem.tierId)} is limited to ${problem.max} in this batch.`;
    case 'PREORDER_CAP':
      return `Each pre-order can be up to ₹${Math.floor(problem.capMinor / 100).toLocaleString('en-IN')} including delivery. Choose fewer items.`;
    default:
      return null;
  }
}

function NoticeBanner({ notice, onDismiss }: { notice: CheckoutNotice | null; onDismiss: () => void }) {
  if (!notice) return null;
  const tone = notice.tone === 'error' ? 'border-error text-cloud' : notice.tone === 'warning' ? 'border-warning text-cloud' : 'border-slate text-cloud';
  return (
    <div role={notice.tone === 'error' ? 'alert' : 'status'} className={`flex items-start justify-between gap-gutter-sm rounded-sm border bg-carbon p-gutter-md font-body text-body-md ${tone}`}>
      <span>{notice.message}</span>
      <button type="button" onClick={onDismiss} className="font-label text-label-sm text-muted hover:text-cloud">
        Dismiss
      </button>
    </div>
  );
}

function QuantityStepper({ tier, quantity, onChange }: { tier: PublicTierDto; quantity: number; onChange: (next: number) => void }) {
  const max = Math.min(tier.maxQtyPerBuyer, tier.maxItems ?? Number.POSITIVE_INFINITY);
  return (
    <div className="flex items-center gap-gutter-xs" role="group" aria-label={`Quantity of ${tier.label}`}>
      <Button size="sm" variant="secondary" aria-label={`One fewer ${tier.label}`} disabled={quantity <= 0} onClick={() => onChange(quantity - 1)}>
        −
      </Button>
      <span className="min-w-[2ch] text-center font-label text-label-lg tabular-nums text-cloud" aria-live="polite">
        {quantity}
      </span>
      <Button size="sm" variant="secondary" aria-label={`One more ${tier.label}`} disabled={tier.soldOut || quantity >= max} onClick={() => onChange(quantity + 1)}>
        +
      </Button>
    </div>
  );
}

function ChooseScreen({ batch, state, dispatch, onContinue }: { batch: PublicBatchDto; state: CheckoutState; dispatch: (event: CheckoutEvent) => void; onContinue: () => void }) {
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const estimate = estimateCart(batch, state);
  const problems = selectionProblems(batch, state)
    .map((problem) => problemText(problem, batch.tiers))
    .filter((text): text is string => text !== null);

  async function checkPincode() {
    if (!/^[1-9]\d{5}$/.test(state.pincode)) {
      setCheckError('Enter a 6-digit PIN code.');
      return;
    }
    setCheckError(null);
    setChecking(true);
    try {
      const result = await getBrowserApi().storefront.serviceability(batch.id, state.pincode);
      dispatch({ type: 'SERVICEABILITY_RESULT', result });
    } catch (error) {
      setCheckError(describeApiError(error));
    } finally {
      setChecking(false);
    }
  }

  const service = state.serviceability;
  return (
    <div className="flex flex-col gap-gutter-lg">
      <ul className="flex flex-col gap-gutter-sm" aria-label="Options">
        {batch.tiers.map((tier) => (
          <li key={tier.id} className="flex flex-wrap items-center justify-between gap-gutter-md rounded-sm border border-slate p-gutter-md">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-label text-label-lg text-cloud">{tier.label}</span>
              <span className="font-label text-label-sm text-muted">
                {tier.variantName}
                {tier.unitsPerItem > 1 ? ` · pack of ${tier.unitsPerItem}` : ''}
                {tier.unitSalePriceLabel ? ` · ${tier.unitSalePriceLabel}` : ''}
              </span>
              <span className="font-body text-body-md text-cloud">
                <Money minor={tier.priceMinor} /> <span className="font-label text-label-sm text-muted">MRP <Money minor={tier.mrpMinor} /> incl. of all taxes</span>
              </span>
              {tier.soldOut ? <span className="font-label text-label-sm text-accent-red">Sold out</span> : null}
            </div>
            <QuantityStepper tier={tier} quantity={state.quantities[tier.id] ?? 0} onChange={(quantity) => dispatch({ type: 'SET_QUANTITY', tierId: tier.id, quantity })} />
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-end gap-gutter-sm">
          <Input
            id="checkout-pincode"
            label="Delivery PIN code"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            value={state.pincode}
            onChange={(e) => dispatch({ type: 'SET_PINCODE', pincode: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void checkPincode();
            }}
            error={checkError ?? undefined}
            className="max-w-[200px]"
          />
          <Button variant="secondary" loading={checking} onClick={() => void checkPincode()}>
            Check
          </Button>
        </div>
        {service ? (
          service.serviceable ? (
            <p className="font-body text-body-md text-cloud" role="status">
              Delivers to {service.zoneLabel ?? service.pincode}: delivery <Money minor={service.deliveryFeeMinor ?? 0} zeroAsFree />
              {service.estDeliveryFrom && service.estDeliveryBy ? `, estimated ${formatIstDateRange(service.estDeliveryFrom, service.estDeliveryBy)}` : ''}.
            </p>
          ) : (
            <p className="font-body text-body-md text-accent-red" role="alert">
              {serviceabilityProblem(service)}
            </p>
          )
        ) : null}
      </div>

      <section aria-labelledby="estimate-heading" className="flex flex-col gap-gutter-xs rounded-sm border border-slate bg-carbon p-gutter-md">
        <h2 id="estimate-heading" className="font-label text-label-lg text-cloud">
          Price breakup
        </h2>
        <dl className="flex flex-col gap-0.5 font-body text-body-md">
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-muted">
              Items ({estimate.items} {estimate.items === 1 ? 'item' : 'items'})
            </dt>
            <dd className="text-cloud">
              <Money minor={estimate.itemsSubtotalMinor} />
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-muted">Delivery</dt>
            <dd className="text-cloud">{estimate.deliveryFeeMinor === null ? 'Check your PIN code' : <Money minor={estimate.deliveryFeeMinor} zeroAsFree />}</dd>
          </div>
          <div className="flex justify-between gap-gutter-sm border-t border-slate pt-gutter-xs">
            <dt className="font-label text-label-lg text-cloud">Total</dt>
            <dd className="font-label text-label-lg text-cloud">{estimate.totalMinor === null ? '—' : <Money minor={estimate.totalMinor} />}</dd>
          </div>
        </dl>
        <p className="font-label text-label-sm text-muted">Prices include GST. No other charges. You confirm the exact total before paying.</p>
      </section>

      {problems.length > 0 ? (
        <ul className="flex flex-col gap-0.5 font-body text-body-md text-accent-red" role="alert">
          {problems.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}

      <div>
        <Button size="lg" disabled={!canContinueFromSelect(batch, state)} onClick={onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}

function ReviewScreen({
  batch,
  state,
  dispatch,
  onPay,
  paying,
  onRetryQuote,
}: {
  batch: PublicBatchDto;
  state: CheckoutState;
  dispatch: (event: CheckoutEvent) => void;
  onPay: () => void;
  paying: boolean;
  onRetryQuote: () => void;
}) {
  const quote = state.quote;
  const deadline = preorderDeadline(batch);
  return (
    <div className="flex flex-col gap-gutter-lg">
      <section aria-labelledby="quote-heading" className="flex flex-col gap-gutter-xs rounded-sm border border-slate bg-carbon p-gutter-md">
        <h2 id="quote-heading" className="font-label text-label-lg text-cloud">
          Your total
        </h2>
        {quote ? (
          <>
            <dl className="flex flex-col gap-0.5 font-body text-body-md">
              <div className="flex justify-between gap-gutter-sm">
                <dt className="text-muted">Items</dt>
                <dd className="text-cloud">
                  <Money minor={quote.itemsSubtotalMinor} />
                </dd>
              </div>
              <div className="flex justify-between gap-gutter-sm">
                <dt className="text-muted">Delivery</dt>
                <dd className="text-cloud">
                  <Money minor={quote.deliveryFeeMinor} zeroAsFree />
                </dd>
              </div>
              <div className="flex justify-between gap-gutter-sm border-t border-slate pt-gutter-xs">
                <dt className="font-label text-label-lg text-cloud">Total to pay</dt>
                <dd className="font-label text-label-lg text-cloud">
                  <Money minor={quote.totalMinor} />
                </dd>
              </div>
            </dl>
            <p className="font-label text-label-sm text-muted">
              Includes <Money minor={quote.includedGstMinor} /> GST. No other charges.
            </p>
          </>
        ) : state.notice ? (
          <div>
            <Button size="sm" variant="secondary" onClick={onRetryQuote}>
              Get the total again
            </Button>
          </div>
        ) : (
          <p className="font-body text-body-md text-muted" aria-busy="true">
            Working out your total…
          </p>
        )}
      </section>

      {/* CP E-Com Rules 5(3): who sells and ships this, and their grievance officer, before payment. */}
      <SellerDisclosure seller={batch.seller} headingId="checkout-seller" className="rounded-sm border border-slate bg-carbon p-gutter-md" />

      <section aria-labelledby="terms-heading" className="flex flex-col gap-gutter-sm">
        <h2 id="terms-heading" className="font-label text-label-lg text-cloud">
          Before you pay
        </h2>
        <ul className="flex list-disc flex-col gap-gutter-xs pl-gutter-md font-body text-body-md text-muted">
          <li>{batchRuleSentence(batch.targetCapitalMinor, deadline)}</li>
          <li>{holdSentence(batch.releasePolicy, 'HELD_UPFRONT', batch.seller.displayName)}</li>
          <li>{refundSentence(deadline)}</li>
          <li>{dispatchSentence(batch)}</li>
          <li>{returnPolicySummary(batch.returnPolicyCode)}</li>
          <li>You can cancel for a full refund until the batch closes.</li>
        </ul>
        <CheckboxField
          id="checkout-terms"
          checked={state.termsAccepted}
          onChange={(e) => dispatch({ type: 'SET_TERMS_ACCEPTED', value: e.target.checked })}
          label={
            <>
              I agree to this batch&apos;s terms ({batch.termsLabel}) and{' '}
              <Link href="/legal" target="_blank" className="text-accent-red hover:underline">
                HunchLabs&apos; buyer terms
              </Link>
              .
            </>
          }
        />
        <CheckboxField
          id="checkout-display"
          checked={state.publicDisplayConsent}
          onChange={(e) => dispatch({ type: 'SET_DISPLAY_CONSENT', value: e.target.checked })}
          label="Optional: show my first initial and city (like “R., Pune”) in this batch’s recent pre-orders."
        />
      </section>

      <div className="flex flex-wrap items-center gap-gutter-sm">
        <Button size="lg" disabled={!canPay(state)} loading={paying} onClick={onPay}>
          {quote ? (
            <>
              Pay&nbsp;<Money minor={quote.totalMinor} />
            </>
          ) : (
            'Pay'
          )}
        </Button>
        <Button variant="ghost" onClick={() => dispatch({ type: 'BACK' })}>
          Change address
        </Button>
      </div>
    </div>
  );
}

function PayingScreen({ state, onMock, onOpenProvider, busy }: { state: CheckoutState; onMock: (outcome: 'success' | 'failure') => void; onOpenProvider: () => void; busy: boolean }) {
  const payment = state.payment;
  if (!payment) return null;
  const mock = isMockPaymentProvider(payment.provider);
  return (
    <div className="flex flex-col gap-gutter-md">
      {state.reservationExpiresAt ? (
        <p className="font-body text-body-md text-muted">Your items are held for you until {formatIstTime(state.reservationExpiresAt)} IST.</p>
      ) : null}
      {mock ? (
        <div className="flex flex-col gap-gutter-sm rounded-sm border border-dashed border-slate p-gutter-md">
          <span className="font-label text-label-lg text-cloud">Test payment (local development only)</span>
          <p className="font-body text-body-md text-muted">
            No real payment provider is connected here. Choose an outcome for <Money minor={payment.amountMinor} />.
          </p>
          <div className="flex flex-wrap gap-gutter-sm">
            <Button loading={busy} onClick={() => onMock('success')}>
              Simulate a successful payment
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => onMock('failure')}>
              Simulate a failed payment
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button size="lg" loading={busy} onClick={onOpenProvider}>
            Pay&nbsp;<Money minor={payment.amountMinor} />
          </Button>
        </div>
      )}
    </div>
  );
}

function Checkout({ batch, code }: { batch: PublicBatchDto; code: string }) {
  const router = useRouter();
  const api = getBrowserApi();
  const { me, signedIn, phoneVerified } = useMe();
  const [state, dispatch] = useReducer(checkoutReducer, initialCheckoutState);
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const [paying, setPaying] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [started, setStarted] = useState(false);
  const screen = screenForStep(state.step);
  const tierOrder = batch.tiers.map((tier) => tier.id);
  const items = selectedItems(state, tierOrder);
  const itemsKey = JSON.stringify(items);

  // Screen 3: price the cart on the server whenever there is no current quote.
  useEffect(() => {
    if (state.step !== 'review' || state.quote || !state.addressId) return;
    const controller = new AbortController();
    const body = { batchId: batch.id, termsVersionId: batch.termsVersionId, items: JSON.parse(itemsKey) as typeof items, addressId: state.addressId };
    api.checkout
      .quote(body, { signal: controller.signal })
      .then((quote) => dispatch({ type: 'QUOTE_RECEIVED', quote, attemptKey: crypto.randomUUID() }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        dispatch({ type: 'API_ERROR', code: apiErrorCode(error) ?? 'UNKNOWN', message: describeApiError(error) });
      });
    return () => controller.abort();
  }, [api, batch.id, batch.termsVersionId, itemsKey, state.step, state.quote, state.addressId, quoteAttempt]);

  // After payment: poll the pre-order until the provider webhook confirms or fails it.
  useEffect(() => {
    if (state.step !== 'confirming' || !state.preorderId) return;
    const preorderId = state.preorderId;
    let attempts = 0;
    let cancelled = false;
    const timer = window.setInterval(() => {
      attempts += 1;
      api.buyer
        .preorder(preorderId)
        .then((preorder) => {
          if (!cancelled) dispatch({ type: 'PREORDER_STATUS', status: preorder.status });
        })
        .catch(() => undefined);
      if (attempts >= POLL_ATTEMPTS) {
        window.clearInterval(timer);
        if (!cancelled) setPollTimedOut(true);
      }
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [api, state.step, state.preorderId]);

  useEffect(() => {
    if (state.step === 'confirmed' && state.preorderId) {
      router.replace(`/checkout/${code}/confirmation?preorder=${encodeURIComponent(state.preorderId)}`);
    }
  }, [router, code, state.step, state.preorderId]);

  function onContinue() {
    if (!started) {
      setStarted(true);
      trackClientEvent({ name: 'preorder.checkout_started', properties: { batchId: batch.id } });
    }
    dispatch({ type: 'CONTINUE', signedIn, phoneVerified });
  }

  async function onPay() {
    if (!canPay(state) || !state.quote || !state.addressId || !state.attemptKey) return;
    setPaying(true);
    try {
      const attribution = checkoutAttributionTouch(readAttributionInBrowser().attribution);
      const created = await api.checkout.createPreorder(
        {
          batchId: batch.id,
          termsVersionId: state.quote.termsVersionId,
          items,
          addressId: state.addressId,
          confirmTotalMinor: state.quote.totalMinor,
          ...(attribution ? { attribution } : {}),
          ...(state.publicDisplayConsent ? { publicDisplayConsent: true } : {}),
        },
        { idempotencyKey: state.attemptKey },
      );
      dispatch({ type: 'PREORDER_CREATED', preorderId: created.preorder.id, payment: created.payment, reservationExpiresAt: created.reservationExpiresAt });
      if (created.payment && !isMockPaymentProvider(created.payment.provider)) {
        await openProvider(created.preorder.id, created.payment);
      }
    } catch (error) {
      const failureCode = apiErrorCode(error) ?? 'UNKNOWN';
      trackClientEvent({ name: 'preorder.checkout_failed', properties: { batchId: batch.id, failureCode: failureCode.toLowerCase() } });
      dispatch({ type: 'API_ERROR', code: failureCode, message: describeApiError(error) });
    } finally {
      setPaying(false);
    }
  }

  async function openProvider(preorderId: string, payment: NonNullable<CheckoutState['payment']>) {
    const outcome = await openRazorpayCheckout(payment);
    if (outcome.kind === 'paid') {
      await api.checkout.paymentCallback(preorderId, { ...outcome.result, provider: payment.provider }).catch(() => undefined);
      dispatch({ type: 'PAYMENT_SUBMITTED' });
    } else if (outcome.kind === 'dismissed') {
      dispatch({ type: 'PAYMENT_DISMISSED' });
    } else {
      dispatch({ type: 'API_ERROR', code: 'PAYMENT_FAILED', message: outcome.message });
    }
  }

  async function onMock(outcome: 'success' | 'failure') {
    const payment = state.payment;
    const preorderId = state.preorderId;
    if (!payment || !preorderId) return;
    setPaying(true);
    try {
      const result = await api.checkout.completeMockPayment(payment.providerOrderId, outcome);
      // Advisory only: the webhook pushed by the mock adapter is the source of truth.
      await api.checkout.paymentCallback(preorderId, { ...result, provider: payment.provider }).catch(() => undefined);
      dispatch({ type: 'PAYMENT_SUBMITTED' });
    } catch (error) {
      dispatch({ type: 'API_ERROR', code: apiErrorCode(error) ?? 'UNKNOWN', message: describeApiError(error) });
    } finally {
      setPaying(false);
    }
  }

  async function onOpenProvider() {
    if (!state.payment || !state.preorderId) return;
    setPaying(true);
    try {
      await openProvider(state.preorderId, state.payment);
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <header className="flex flex-col gap-gutter-xs">
        <Link href={`/b/${code}`} className="font-label text-label-lg text-accent-red hover:underline">
          {batch.product.brandName}
        </Link>
        <h1 className="font-headline text-headline-sm text-cloud">Pre-order {batch.product.title}</h1>
        <p className="font-label text-label-sm text-muted">Batch #{batch.number} · pre-orders on HunchLabs</p>
      </header>

      {screen !== 'done' ? <WizardSteps steps={screenSteps(screen)} ariaLabel="Checkout steps" /> : null}
      <NoticeBanner notice={state.notice} onDismiss={() => dispatch({ type: 'DISMISS_NOTICE' })} />

      {state.step === 'select' ? <ChooseScreen batch={batch} state={state} dispatch={dispatch} onContinue={onContinue} /> : null}

      {state.step === 'identify' ? (
        <div className="flex flex-col gap-gutter-md">
          <PhoneOtpInline onVerified={() => dispatch({ type: 'IDENTIFIED' })} heading="Verify your mobile number to pre-order" />
          <div>
            <Button variant="ghost" onClick={() => dispatch({ type: 'BACK' })}>
              Back
            </Button>
          </div>
        </div>
      ) : null}

      {state.step === 'address' ? (
        <div className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-cloud">Where should we deliver?</h2>
          <AddressStep
            batchId={batch.id}
            pincode={state.pincode}
            phoneE164={me?.user?.phone ?? null}
            selectedId={state.addressId}
            onSelect={(address) => dispatch({ type: 'ADDRESS_SELECTED', addressId: address.id, pincode: address.pincode })}
          />
          <div>
            <Button variant="ghost" onClick={() => dispatch({ type: 'BACK' })}>
              Back to options
            </Button>
          </div>
        </div>
      ) : null}

      {state.step === 'review' ? (
        <ReviewScreen batch={batch} state={state} dispatch={dispatch} onPay={() => void onPay()} paying={paying} onRetryQuote={() => {
          dispatch({ type: 'DISMISS_NOTICE' });
          setQuoteAttempt((n) => n + 1);
        }} />
      ) : null}

      {state.step === 'paying' ? <PayingScreen state={state} onMock={(outcome) => void onMock(outcome)} onOpenProvider={() => void onOpenProvider()} busy={paying} /> : null}

      {state.step === 'confirming' || state.step === 'confirmed' ? (
        <div className="flex flex-col gap-gutter-sm" role="status" aria-live="polite">
          <p className="font-title text-title-md text-cloud">{state.step === 'confirmed' ? 'Confirmed. Taking you to your receipt…' : 'Confirming your payment…'}</p>
          {pollTimedOut && state.preorderId ? (
            <p className="font-body text-body-md text-muted">
              This is taking longer than usual. We&apos;ll message you when the payment partner confirms it. You can also check{' '}
              <Link href={`/orders/${state.preorderId}`} className="text-accent-red hover:underline">
                your pre-order
              </Link>
              .
            </p>
          ) : (
            <p className="font-body text-body-md text-muted">Please keep this page open. It usually takes a few seconds.</p>
          )}
        </div>
      ) : null}

      {state.step === 'failed' ? (
        <div className="flex flex-wrap gap-gutter-sm">
          <Button onClick={() => dispatch({ type: 'BACK' })}>Try again</Button>
          <Link href={`/b/${code}`} className="inline-flex items-center font-label text-label-lg text-muted hover:text-cloud">
            Back to the batch
          </Link>
        </div>
      ) : null}

      {state.step === 'closed' ? (
        <Link href={`/b/${code}`} className="font-label text-label-lg text-accent-red hover:underline">
          Back to the batch page
        </Link>
      ) : null}
    </div>
  );
}

/** `/checkout/[code]`: loads the batch fresh (never from the ISR cache) and runs the checkout. */
export function CheckoutFlow({ code }: { code: string }) {
  const resolution = useApiQuery<ShareCodeResolutionDto>(`checkout-batch:${code}`, (signal) =>
    getBrowserApi().storefront.batchByCode(code, { signal, fetchInit: { cache: 'no-store' } }),
  );
  return (
    <QueryState query={resolution} loadingLabel="Loading the batch">
      {(data) => <Checkout batch={data.batch} code={code} />}
    </QueryState>
  );
}
