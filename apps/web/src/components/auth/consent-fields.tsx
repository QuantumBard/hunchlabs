'use client';

import Link from 'next/link';
import { CheckboxField } from '@hunchlabs/ui';
import type { MarketingChoice } from '@/lib/session/bootstrap';

export interface ConsentFieldsProps {
  idPrefix: string;
  ageConfirmed: boolean;
  onAgeConfirmedChange: (next: boolean) => void;
  marketing: MarketingChoice;
  onMarketingChange: (next: MarketingChoice) => void;
  /** Hide the marketing opt-ins (e.g. when only the required consent is missing). */
  showMarketing?: boolean;
  disabled?: boolean;
  error?: string | null;
}

/**
 * Sign-up consent (Plan 01 §8.2, K-15): one required, unticked box for 18+ and the Terms and
 * Privacy Notice, plus separate, optional, unticked marketing opt-ins per channel.
 */
export function ConsentFields({
  idPrefix,
  ageConfirmed,
  onAgeConfirmedChange,
  marketing,
  onMarketingChange,
  showMarketing = true,
  disabled = false,
  error = null,
}: ConsentFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-gutter-xs" disabled={disabled}>
      <legend className="sr-only">Consent</legend>
      <CheckboxField
        id={`${idPrefix}-age-terms`}
        name="ageAndTerms"
        required
        checked={ageConfirmed}
        onChange={(event) => onAgeConfirmedChange(event.target.checked)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${idPrefix}-consent-error` : undefined}
        label={
          <span>
            I am 18 or older and agree to the{' '}
            <Link href="/legal#terms" target="_blank" className="text-accent-red underline">
              Terms
            </Link>{' '}
            and{' '}
            <Link href="/legal#privacy" target="_blank" className="text-accent-red underline">
              Privacy Notice
            </Link>
            .
          </span>
        }
      />
      {error ? (
        <span id={`${idPrefix}-consent-error`} className="font-label text-label-sm text-accent-red">
          {error}
        </span>
      ) : null}
      {showMarketing ? (
        <div className="flex flex-col gap-0.5 rounded-sm border border-slate bg-obsidian/60 px-gutter-sm py-gutter-xs">
          <span className="font-label text-label-sm text-muted">
            Optional: send me HunchLabs updates and offers by
          </span>
          <div className="flex flex-wrap gap-x-gutter-md">
            <CheckboxField
              id={`${idPrefix}-mkt-email`}
              name="marketingEmail"
              checked={Boolean(marketing.email)}
              onChange={(event) => onMarketingChange({ ...marketing, email: event.target.checked })}
              label="Email"
            />
            <CheckboxField
              id={`${idPrefix}-mkt-whatsapp`}
              name="marketingWhatsapp"
              checked={Boolean(marketing.whatsapp)}
              onChange={(event) => onMarketingChange({ ...marketing, whatsapp: event.target.checked })}
              label="WhatsApp"
            />
            <CheckboxField
              id={`${idPrefix}-mkt-sms`}
              name="marketingSms"
              checked={Boolean(marketing.sms)}
              onChange={(event) => onMarketingChange({ ...marketing, sms: event.target.checked })}
              label="SMS"
            />
          </div>
          <span className="font-label text-label-sm text-muted">
            You can change these anytime in Account → Privacy.
          </span>
        </div>
      ) : null}
    </fieldset>
  );
}
