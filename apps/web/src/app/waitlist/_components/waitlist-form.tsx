'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, useRef, useState, useSyncExternalStore } from 'react';
import { type WaitlistJoinResultDto, waitlistJoinResultSchema } from '@hunchlabs/contracts';
import { Button, Card, CheckboxField, Input, Select } from '@hunchlabs/ui';

import { CATEGORIES } from '@/app/(marketing)/_lib/site';
import { TurnstileWidget, isTurnstileEnabled } from '@/components/auth/turnstile-widget';
import { trackClientEvent } from '@/lib/analytics/client';
import { browserApiBaseUrl } from '@/lib/api/config';
import { readAttributionInBrowser } from '@/lib/attribution';
import { formatIstDateTime } from '@/lib/public-data/format';

import {
  AUDIENCE_OPTIONS,
  EMPTY_WAITLIST_FORM,
  SOURCE_OPTIONS,
  type WaitlistCategoryValue,
  type WaitlistFieldErrors,
  type WaitlistFormState,
  type WaitlistRoleChoice,
  buildWaitlistPayload,
  plannedMonthOptions,
  referrerFromParam,
} from '../_lib/waitlist-payload';

/** Sent when Turnstile is not configured (local development); the API then skips the check. */
const NO_TURNSTILE_TOKEN = 'turnstile-not-configured';

const CATEGORY_CHOICES: ReadonlyArray<{ value: WaitlistCategoryValue; label: string; note: string }> = [
  ...CATEGORIES.map((category) => ({
    value: category.id as WaitlistCategoryValue,
    label: category.title,
    note: category.availabilityLabel,
  })),
  { value: 'other', label: 'Something else', note: "We'll tell you when your category opens" },
];

type MonthOption = { value: string; label: string };
const NO_MONTHS: MonthOption[] = [];
let monthCache: { key: string; options: MonthOption[] } | null = null;

function clientMonthOptions(): MonthOption[] {
  const now = new Date();
  const key = `${now.getUTCFullYear()}-${now.getUTCMonth()}`;
  if (monthCache?.key !== key) monthCache = { key, options: plannedMonthOptions(now) };
  return monthCache.options;
}

function serverMonthOptions(): MonthOption[] {
  return NO_MONTHS;
}

function subscribeToNothing(): () => void {
  return () => {};
}

type Submission =
  | { state: 'idle' }
  | { state: 'submitting' }
  | { state: 'done'; result: WaitlistJoinResultDto; channels: { email: boolean; whatsapp: boolean } };

function analyticsRole(role: WaitlistRoleChoice): 'seller' | 'buyer' {
  return role === 'SELLER' ? 'seller' : 'buyer';
}

export function WaitlistForm({ noticeVersion }: { noticeVersion: string }) {
  const params = useSearchParams();
  const initialRole: WaitlistRoleChoice = params.get('role') === 'buyer' ? 'BUYER' : 'SELLER';
  const referrerParam = referrerFromParam(params.get('ref'));

  const [form, setForm] = useState<WaitlistFormState>({ ...EMPTY_WAITLIST_FORM, role: initialRole });
  const [errors, setErrors] = useState<WaitlistFieldErrors>({});
  const [submission, setSubmission] = useState<Submission>({ state: 'idle' });
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const started = useRef<WaitlistRoleChoice | null>(null);

  // Month options depend on today's date: empty in server HTML (which may be cached), filled on the client.
  const months = useSyncExternalStore(subscribeToNothing, clientMonthOptions, serverMonthOptions);

  const isSeller = form.role === 'SELLER';

  function update<K extends keyof WaitlistFormState>(key: K, value: WaitlistFormState[K]) {
    if (started.current !== form.role) {
      started.current = form.role;
      trackClientEvent({ name: 'waitlist.form_started', properties: { role: analyticsRole(form.role) } });
    }
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current) && !current.form) return current;
      const next = { ...current };
      delete next[key];
      delete next.form;
      return next;
    });
  }

  function switchRole(role: WaitlistRoleChoice) {
    setForm((current) => ({ ...current, role, categories: [] }));
    setErrors({});
  }

  function toggleCategory(value: WaitlistCategoryValue) {
    if (isSeller) {
      update('categories', [value]);
      return;
    }
    update('categories', form.categories.includes(value) ? form.categories.filter((item) => item !== value) : [...form.categories, value]);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submission.state === 'submitting') return;
    const turnstileOn = isTurnstileEnabled();
    if (turnstileOn && !turnstileToken) {
      setErrors({ form: 'Please wait for the security check to finish, then try again.' });
      return;
    }
    const stored = readAttributionInBrowser();
    const built = buildWaitlistPayload(form, {
      noticeVersion,
      turnstileToken: turnstileOn && turnstileToken ? turnstileToken : NO_TURNSTILE_TOKEN,
      anonymousId: stored.anonymousId,
      attribution: stored.attribution,
      referrerCode: referrerParam ?? stored.referralCode,
    });
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }

    setSubmission({ state: 'submitting' });
    try {
      const response = await fetch(`${browserApiBaseUrl()}/v1/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(built.payload),
      });
      const body = (await response.json().catch(() => null)) as { data?: unknown; error?: { code?: string; details?: { retryAfterSec?: number } } } | null;
      if (!response.ok) {
        setErrors({ form: errorMessage(body?.error?.code, body?.error?.details?.retryAfterSec) });
        setSubmission({ state: 'idle' });
        if (turnstileOn) setTurnstileReset((value) => value + 1);
        return;
      }
      const result = waitlistJoinResultSchema.parse(body?.data);
      trackClientEvent({
        name: 'waitlist.joined',
        properties: {
          role: analyticsRole(form.role),
          ...(isSeller && form.categories[0] ? { categoryHint: form.categories[0] } : {}),
          ...(isSeller && built.payload.audienceSizeBucket ? { audienceSizeBucket: built.payload.audienceSizeBucket } : {}),
          hasReferralCode: Boolean(built.payload.referrerCode),
        },
      });
      setSubmission({ state: 'done', result, channels: { email: form.emailUpdates, whatsapp: form.whatsappUpdates } });
    } catch {
      setErrors({ form: "We couldn't reach HunchLabs. Check your connection and try again." });
      setSubmission({ state: 'idle' });
      if (turnstileOn) setTurnstileReset((value) => value + 1);
    }
  }

  if (submission.state === 'done') {
    return <WaitlistConfirmation result={submission.result} channels={submission.channels} />;
  }

  const submitting = submission.state === 'submitting';
  return (
    <Card variant="elevated" className="flex flex-col gap-gutter-lg">
      <div role="tablist" aria-label="Who is joining" className="grid grid-cols-2 gap-gutter-xs rounded-full border border-slate p-1">
        {(['SELLER', 'BUYER'] as const).map((role) => (
          <button
            key={role}
            type="button"
            role="tab"
            aria-selected={form.role === role}
            onClick={() => switchRole(role)}
            className={`rounded-full px-gutter-md py-2 font-label text-label-lg transition-colors ${
              form.role === role ? 'bg-dark-primary text-dark-on-primary' : 'text-muted hover:text-cloud'
            }`}
          >
            {role === 'SELLER' ? "I'm a maker" : 'I want first-batch alerts'}
          </button>
        ))}
      </div>

      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-gutter-md" aria-describedby={errors.form ? 'waitlist-form-error' : undefined}>
        {isSeller ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <Input id="wl-name" label="Your name" required autoComplete="name" maxLength={160} value={form.name} error={errors.name} onChange={(event) => update('name', event.target.value)} />
              <Input
                id="wl-brand"
                label="Brand"
                required
                autoComplete="organization"
                maxLength={160}
                hint="A working name is fine."
                value={form.brand}
                error={errors.brand}
                onChange={(event) => update('brand', event.target.value)}
              />
            </div>
            <Select
              id="wl-category"
              label="Category"
              required
              value={form.categories[0] ?? ''}
              error={errors.categories}
              hint={form.categories[0] === 'other' ? "We're starting with food, apparel and home. We'll tell you when your category opens." : undefined}
              onChange={(event) => event.target.value && toggleCategory(event.target.value as WaitlistCategoryValue)}
            >
              <option value="" disabled>
                Choose the closest match
              </option>
              {CATEGORY_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label} ({choice.note})
                </option>
              ))}
            </Select>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <Input id="wl-city" label="City" required autoComplete="address-level2" maxLength={80} value={form.city} error={errors.city} onChange={(event) => update('city', event.target.value)} />
              <Input
                id="wl-instagram"
                label="Public Instagram handle (optional)"
                autoComplete="off"
                maxLength={31}
                placeholder="@yourbrand"
                value={form.instagramHandle}
                error={errors.instagramHandle}
                onChange={(event) => update('instagramHandle', event.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <Select
                id="wl-audience"
                label="People you can reach today"
                hint="Followers, WhatsApp contacts and customers, roughly."
                value={form.audienceSizeBucket}
                onChange={(event) => update('audienceSizeBucket', event.target.value)}
              >
                <option value="">Not sure</option>
                {AUDIENCE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              <Select id="wl-month" label="When do you want to make your first batch?" value={form.plannedMonth} onChange={(event) => update('plannedMonth', event.target.value)}>
                <option value="">Not sure yet</option>
                {months.map((month) => (
                  <option key={month.value} value={month.value}>
                    {month.label}
                  </option>
                ))}
              </Select>
            </div>
          </>
        ) : (
          <>
            <fieldset className="flex flex-col gap-gutter-xs" aria-describedby={errors.categories ? 'wl-categories-error' : undefined}>
              <legend className="font-label text-label-sm text-cloud mb-gutter-xs">What would you like to hear about?</legend>
              {CATEGORY_CHOICES.filter((choice) => choice.value !== 'other').map((choice) => (
                <CheckboxField
                  key={choice.value}
                  id={`wl-cat-${choice.value}`}
                  checked={form.categories.includes(choice.value)}
                  onChange={() => toggleCategory(choice.value)}
                  label={
                    <>
                      {choice.label} <span className="text-muted/80">({choice.note})</span>
                    </>
                  }
                />
              ))}
              {errors.categories ? (
                <span id="wl-categories-error" role="alert" className="font-label text-label-sm text-accent-red">
                  {errors.categories}
                </span>
              ) : null}
            </fieldset>
            <Input id="wl-city" label="City (optional)" autoComplete="address-level2" maxLength={80} value={form.city} onChange={(event) => update('city', event.target.value)} />
          </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <Input
            id="wl-email"
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={320}
            value={form.email}
            error={errors.email}
            onChange={(event) => update('email', event.target.value)}
          />
          <Input
            id="wl-phone"
            label="WhatsApp number"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="98765 43210"
            maxLength={16}
            value={form.phone}
            error={errors.phone}
            hint="Indian mobile numbers only."
            onChange={(event) => update('phone', event.target.value)}
          />
        </div>

        {isSeller ? (
          <Select id="wl-source" label="How did you hear about us? (optional)" value={form.source} onChange={(event) => update('source', event.target.value)}>
            <option value="">Choose one</option>
            {SOURCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        ) : null}

        {/* Honeypot: invisible to people and assistive tech; bots that fill it are rejected. */}
        <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
          <label htmlFor="wl-website">Website</label>
          <input id="wl-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => update('website', event.target.value)} />
        </div>

        <fieldset className="flex flex-col gap-gutter-xs border-t border-slate pt-gutter-md">
          <legend className="sr-only">Updates and privacy</legend>
          <CheckboxField
            id="wl-whatsapp-updates"
            checked={form.whatsappUpdates}
            onChange={(event) => update('whatsappUpdates', event.target.checked)}
            label={isSeller ? 'Send me waitlist and launch updates on WhatsApp.' : 'Tell me about new batches on WhatsApp.'}
          />
          {errors.whatsappUpdates ? (
            <span role="alert" className="font-label text-label-sm text-accent-red">
              {errors.whatsappUpdates}
            </span>
          ) : null}
          <CheckboxField
            id="wl-email-updates"
            checked={form.emailUpdates}
            onChange={(event) => update('emailUpdates', event.target.checked)}
            label={isSeller ? 'Send me waitlist and launch updates by email.' : 'Tell me about new batches by email.'}
          />
          {errors.emailUpdates ? (
            <span role="alert" className="font-label text-label-sm text-accent-red">
              {errors.emailUpdates}
            </span>
          ) : null}
          <CheckboxField
            id="wl-privacy"
            required
            checked={form.privacyAccepted}
            onChange={(event) => update('privacyAccepted', event.target.checked)}
            label={
              <>
                I have read the{' '}
                <Link href="/legal#privacy" className="text-accent-red underline underline-offset-2 hover:text-cloud">
                  Privacy Notice
                </Link>{' '}
                and agree to HunchLabs using these details to manage my waitlist place. Updates are optional, and you can stop them at any time.
              </>
            }
          />
          {errors.privacyAccepted ? (
            <span role="alert" className="font-label text-label-sm text-accent-red">
              {errors.privacyAccepted}
            </span>
          ) : null}
        </fieldset>

        <TurnstileWidget action="waitlist" onToken={setTurnstileToken} resetSignal={turnstileReset} />

        {errors.form ? (
          <p id="waitlist-form-error" role="alert" className="font-body text-body-md text-accent-red">
            {errors.form}
          </p>
        ) : null}

        <Button type="submit" size="lg" loading={submitting} className="self-start">
          {isSeller ? 'Join the Founding Makers waitlist' : 'Get first-batch alerts'}
        </Button>
      </form>
    </Card>
  );
}

function errorMessage(code: string | undefined, retryAfterSec: number | undefined): string {
  switch (code) {
    case 'RATE_LIMITED': {
      const minutes = retryAfterSec ? Math.max(1, Math.ceil(retryAfterSec / 60)) : null;
      return minutes ? `Too many attempts. Please try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.` : 'Too many attempts. Please try again later.';
    }
    case 'CAPTCHA_FAILED':
      return 'The security check did not pass. Please try again.';
    case 'VALIDATION_ERROR':
      return 'Some details look wrong. Please check the form and try again.';
    default:
      return 'Something went wrong on our side. Please try again.';
  }
}

function WaitlistConfirmation({ result, channels }: { result: WaitlistJoinResultDto; channels: { email: boolean; whatsapp: boolean } }) {
  const [copied, setCopied] = useState(false);
  const shareUrl = result.referralPath && typeof window !== 'undefined' ? `${window.location.origin}${result.referralPath}` : null;
  const asOf = formatIstDateTime(result.asOf);
  const channelText = [channels.whatsapp ? 'WhatsApp' : null, channels.email ? 'email' : null].filter(Boolean).join(' and ');

  async function copyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (result.role === 'BUYER') {
    return (
      <Card variant="elevated" className="flex flex-col gap-gutter-sm" role="status">
        <h2 className="font-headline text-headline-md text-cloud">You&apos;re on the list for first-batch alerts.</h2>
        <p className="font-body text-body-lg text-muted">
          {channelText
            ? `We'll message you on ${channelText} when a batch in your categories opens. Nothing else, and you can stop at any time.`
            : 'You did not choose an updates channel, so we will not message you.'}
        </p>
        <p className="font-body text-body-md text-muted">Every batch is all-or-nothing: if it doesn&apos;t reach its goal, everyone is refunded automatically.</p>
      </Card>
    );
  }

  return (
    <Card variant="elevated" className="flex flex-col gap-gutter-md" role="status">
      <h2 className="font-headline text-headline-md text-cloud">You&apos;re on the Founding Makers waitlist.</h2>
      {result.status === 'WAITING' && result.position !== null && result.waitingCount !== null ? (
        <div className="flex flex-col gap-gutter-xs">
          <p className="font-headline text-headline-lg text-cloud">
            #{result.position} <span className="font-body text-body-lg text-muted">of {result.waitingCount} makers waiting</span>
          </p>
          <p className="font-label text-label-sm text-muted">As of {asOf}. This is your real place right now.</p>
          <p className="font-body text-body-md text-muted">
            We invite makers in small weekly cohorts, in order of readiness and category fit, so your place can change as others join.
          </p>
        </div>
      ) : (
        <p className="font-body text-body-lg text-muted">
          You have already been invited. Look for your invite code in your email or WhatsApp, or contact us if you can&apos;t find it.
        </p>
      )}
      {shareUrl ? (
        <div className="flex flex-col gap-gutter-xs border-t border-slate pt-gutter-md">
          <p className="font-body text-body-md text-cloud">Know another maker planning a first batch?</p>
          <p className="font-body text-body-md text-muted">
            Share your link. When a maker joins with it, you move up the list. That means an earlier onboarding slot only, never a fee credit or cash.
          </p>
          <div className="flex flex-col sm:flex-row gap-gutter-sm sm:items-center">
            <code className="rounded-sm border border-slate bg-obsidian px-3 py-2 font-label text-label-sm text-cloud break-all">{shareUrl}</code>
            <Button variant="secondary" size="sm" onClick={copyLink}>
              {copied ? 'Copied' : 'Copy link'}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
