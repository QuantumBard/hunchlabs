'use client';

import { useState } from 'react';
import { normaliseIndianMobile, registerInterestSchema, type RegisterInterestInput } from '@hunchlabs/contracts';
import { Button, CheckboxField, Input } from '@hunchlabs/ui';
import { TurnstileWidget, isTurnstileEnabled } from '@/components/auth/turnstile-widget';
import { useMe } from '@/hooks/use-me';
import { getBrowserApi } from '@/lib/api/browser';
import { describeApiError } from '@/lib/api/errors';

type Channel = RegisterInterestInput['channel'];

const CHANNELS: ReadonlyArray<{ value: Channel; label: string }> = [
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'SMS', label: 'SMS' },
  { value: 'EMAIL', label: 'Email' },
];

export interface NotifyMeFormProps {
  /** Register for a batch, or for the product's next batch. */
  target: { kind: 'batch'; batchId: string } | { kind: 'product'; productId: string };
  /** What we will notify about, e.g. "when this batch opens". */
  about: string;
  makerName: string;
}

/**
 * "Notify me" (Plan 03 G5). Interest is never counted as demand or shown as pre-orders. Consent is
 * explicit and unticked; signed-in buyers don't re-enter a contact.
 */
export function NotifyMeForm({ target, about, makerName }: NotifyMeFormProps) {
  const { me } = useMe();
  const signedIn = me !== null;
  const [channel, setChannel] = useState<Channel>('WHATSAPP');
  const [contact, setContact] = useState('');
  const [consent, setConsent] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const needsCaptcha = !signedIn && isTurnstileEnabled();

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const body: Record<string, unknown> = { channel, notifyConsent: consent ? true : undefined };
    if (!signedIn) {
      if (channel === 'EMAIL') body.email = contact.trim();
      else {
        const phone = normaliseIndianMobile(contact);
        if (!phone) {
          setError('Enter a 10-digit Indian mobile number.');
          return;
        }
        body.phoneE164 = phone;
      }
      if (turnstileToken) body.turnstileToken = turnstileToken;
    }
    const parsed = registerInterestSchema.safeParse(body);
    if (!parsed.success) {
      setError(consent ? (parsed.error.issues[0]?.message ?? 'Check your details.') : 'Tick the box to agree to be notified.');
      return;
    }
    setPending(true);
    try {
      const api = getBrowserApi();
      if (target.kind === 'batch') await api.storefront.registerBatchInterest(target.batchId, parsed.data);
      else await api.storefront.registerProductInterest(target.productId, parsed.data);
      setDone(true);
    } catch (caught) {
      setError(describeApiError(caught));
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="font-body text-body-md text-cloud">
        Done. We&apos;ll message you {about}. You can stop these messages at any time.
      </p>
    );
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-gutter-sm" noValidate>
      <fieldset className="flex flex-wrap gap-gutter-sm">
        <legend className="mb-gutter-xs font-label text-label-sm text-muted">Notify me by</legend>
        {CHANNELS.map((option) => (
          <label key={option.value} className="flex cursor-pointer items-center gap-gutter-xs font-label text-label-lg text-cloud">
            <input type="radio" name="notify-channel" value={option.value} checked={channel === option.value} onChange={() => setChannel(option.value)} className="accent-signal-red" />
            {option.label}
          </label>
        ))}
      </fieldset>
      {!signedIn ? (
        channel === 'EMAIL' ? (
          <Input id="notify-email" type="email" label="Email" autoComplete="email" value={contact} onChange={(e) => setContact(e.target.value)} />
        ) : (
          <Input id="notify-phone" type="tel" inputMode="numeric" label="Mobile number" autoComplete="tel-national" placeholder="98765 43210" value={contact} onChange={(e) => setContact(e.target.value)} />
        )
      ) : null}
      <CheckboxField
        id="notify-consent"
        checked={consent}
        onChange={(e) => setConsent(e.target.checked)}
        label={`Message me about this ${target.kind === 'batch' ? 'batch' : 'product'} from ${makerName} via HunchLabs. Only about this, and I can stop at any time.`}
      />
      {needsCaptcha ? <TurnstileWidget onToken={setTurnstileToken} action="notify_me" /> : null}
      {error ? (
        <p role="alert" className="font-body text-body-md text-accent-red">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" variant="secondary" loading={pending} disabled={!consent || (needsCaptcha && !turnstileToken)}>
          Notify me
        </Button>
      </div>
    </form>
  );
}
