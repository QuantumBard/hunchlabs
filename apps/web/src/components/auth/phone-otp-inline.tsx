'use client';

/**
 * Inline phone sign-in for checkout (Plan 01 §4.1, Plan 02 §5): +91 mobile, 6-digit code, no
 * password. The account is created on first verification (`shouldCreateUser: true`) and
 * provisioned with the unticked 18+/Terms consent captured here. Signed-in users with a verified
 * phone just see "Continuing as …"; signed-in users without one verify a phone (`phone_change`).
 *
 * `onVerified` fires once per verified user (again after "Not you?" and a new sign-in).
 */
import type { FormEvent } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { normaliseIndianMobile, type MeDto } from '@hunchlabs/contracts';
import { Button, Input } from '@hunchlabs/ui';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { ConsentFields } from '@/components/auth/consent-fields';
import { OtpVerifyForm } from '@/components/auth/otp-verify-form';
import { captchaOption, isTurnstileEnabled, TurnstileWidget } from '@/components/auth/turnstile-widget';
import { maskContact } from '@/lib/auth-flow';
import { ApiError, apiRequest } from '@/lib/session/api';
import { describeAuthError } from '@/lib/session/auth-errors';
import { bootstrapAccount, needsBootstrap, type MarketingChoice } from '@/lib/session/bootstrap';
import { loadMe, primeMe, useMe } from '@/lib/session/use-me';
import { getAccessToken, requireSupabase, signOut, useSession } from '@/lib/session/use-session';

export interface PhoneOtpInlineResult {
  me: MeDto;
  accessToken: string;
}

export interface PhoneOtpInlineProps {
  onVerified: (result: PhoneOtpInlineResult) => void;
  /** Consent surface recorded with the sign-up (default `checkout`). */
  surface?: string;
  heading?: string;
  /** Ask for a name when the account has none (default `true`). */
  collectName?: boolean;
}

type Step = 'phone' | 'code' | 'consent' | 'name';

function hasMarketing(choice: MarketingChoice): boolean {
  return Boolean(choice.email || choice.whatsapp || choice.sms);
}

/** The verified phone of a fully provisioned account, else `null`. */
function verifiedPhoneOf(me: MeDto | null): string | null {
  if (!me || !me.provisioned || me.needsConsent || !me.user?.phoneVerified || !me.user.phone) return null;
  return normaliseIndianMobile(me.user.phone) ?? me.user.phone;
}

export function PhoneOtpInline({
  onVerified,
  surface = 'checkout',
  heading = 'Verify your mobile number',
  collectName = true,
}: PhoneOtpInlineProps) {
  const headingId = useId();
  const session = useSession();
  const { me } = useMe();
  const [step, setStep] = useState<Step>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [mode, setMode] = useState<'sms' | 'phone_change'>('sms');
  const [sentAt, setSentAt] = useState(0);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [marketing, setMarketing] = useState<MarketingChoice>({});
  const [consentError, setConsentError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [deliveredFor, setDeliveredFor] = useState<string | null>(null);
  const deliveredRef = useRef<string | null>(null);
  const onVerifiedRef = useRef(onVerified);

  useEffect(() => {
    onVerifiedRef.current = onVerified;
  }, [onVerified]);

  const signedIn = session.status === 'authenticated';
  const verifiedPhone = signedIn ? verifiedPhoneOf(me) : null;
  const needsName = collectName && !me?.user?.name;
  const continuing = Boolean(verifiedPhone) && step === 'phone';
  const showConsent = !signedIn || !me || needsBootstrap(me);

  // Already signed in with a verified phone (and a name, if asked for): continue once.
  useEffect(() => {
    if (!continuing || !me || needsName) return;
    const userId = me.auth.userId;
    if (deliveredRef.current === userId) return;
    deliveredRef.current = userId;
    getAccessToken()
      .then((token) => {
        if (!token) {
          deliveredRef.current = null;
          return;
        }
        setDeliveredFor(userId);
        onVerifiedRef.current({ me, accessToken: token });
      })
      .catch(() => {
        deliveredRef.current = null;
      });
  }, [continuing, me, needsName]);

  async function deliver(current: MeDto) {
    const token = await getAccessToken();
    if (!token) throw new ApiError({ status: 401, code: 'AUTH_REQUIRED', message: 'Sign in to continue.' });
    deliveredRef.current = current.auth.userId;
    setDeliveredFor(current.auth.userId);
    setStep('phone');
    onVerifiedRef.current({ me: current, accessToken: token });
  }

  async function completeAccount() {
    const token = await getAccessToken();
    if (!token) throw new ApiError({ status: 401, code: 'AUTH_REQUIRED', message: 'Sign in to continue.' });
    let current = await loadMe();
    if (needsBootstrap(current)) {
      if (!ageConfirmed) {
        setStep('consent');
        return;
      }
      current = await bootstrapAccount(
        token,
        current,
        { ageConfirmed: true, ...(hasMarketing(marketing) ? { marketing } : {}) },
        { surface },
      );
      primeMe(current);
    }
    if (collectName && !current.user?.name) {
      setStep('name');
      return;
    }
    await deliver(current);
  }

  async function sendCode(phone: string, token: string | null) {
    const supabase = requireSupabase();
    if (signedIn) {
      const { error: updateError } = await supabase.auth.updateUser({ phone });
      if (updateError) throw updateError;
      setMode('phone_change');
    } else {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        phone,
        options: { shouldCreateUser: true, channel: 'sms', ...captchaOption(token) },
      });
      if (otpError) throw otpError;
      setMode('sms');
    }
    setTarget(phone);
    setSentAt(Date.now());
  }

  async function handlePhoneSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setConsentError(null);
    if (!session.configured) {
      setError(describeAuthError('auth_not_configured').message);
      return;
    }
    const phone = normaliseIndianMobile(phoneInput);
    if (!phone) {
      setError('Enter a 10-digit Indian mobile number.');
      return;
    }
    if (showConsent && !ageConfirmed) {
      setConsentError('Tick this box to confirm you’re 18 or older and agree to the Terms and Privacy Notice.');
      return;
    }
    if (!signedIn && isTurnstileEnabled() && !captchaToken) {
      setError('Complete the security check first.');
      return;
    }
    setLoading(true);
    try {
      await sendCode(phone, captchaToken);
      setStep('code');
    } catch (sendError) {
      setError(describeAuthError(sendError, { field: 'phone' }).message);
      setCaptchaReset((value) => value + 1);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend(token: string | null) {
    if (!target) return;
    const supabase = requireSupabase();
    if (mode === 'phone_change') {
      const { error: resendError } = await supabase.auth.resend({ type: 'phone_change', phone: target });
      if (resendError) throw resendError;
      setSentAt(Date.now());
      return;
    }
    await sendCode(target, token);
  }

  async function handleConsentSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ageConfirmed) {
      setConsentError('Tick this box to confirm you’re 18 or older and agree to the Terms and Privacy Notice.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await completeAccount();
    } catch (consentSubmitError) {
      setError(describeAuthError(consentSubmitError).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleNameSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter your name as it should appear on your order.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      await apiRequest<unknown>('/me', { method: 'PATCH', accessToken: token, body: { name: trimmed.slice(0, 160) } });
      await deliver(await loadMe());
    } catch (nameError) {
      setError(describeAuthError(nameError).message);
    } finally {
      setLoading(false);
    }
  }

  async function notYou() {
    setError(null);
    await signOut('local');
    deliveredRef.current = null;
    setDeliveredFor(null);
    setTarget(null);
    setPhoneInput('');
    setStep('phone');
  }

  const delivered = Boolean(me && deliveredFor === me.auth.userId);
  const done = continuing || delivered;
  const authPhone = me?.auth.phone ? (normaliseIndianMobile(me.auth.phone) ?? me.auth.phone) : null;
  const displayPhone = verifiedPhone ?? target ?? authPhone;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-gutter-md">
      <h2 id={headingId} className="font-title text-title-md text-cloud">
        {heading}
      </h2>

      {done && displayPhone ? (
        <div className="flex flex-col gap-gutter-sm">
          <p className="font-body text-body-md text-muted" aria-live="polite">
            Continuing as <strong className="text-cloud">{maskContact(displayPhone)}</strong>
            {' · '}
            <button type="button" onClick={() => void notYou()} className="font-label text-accent-red hover:text-cloud">
              Not you?
            </button>
          </p>
          {needsName && !delivered ? (
            <form onSubmit={handleNameSubmit} className="flex flex-col gap-gutter-sm" noValidate>
              <Input
                id={`${headingId}-name`}
                label="Your name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <AuthAlert message={error} />
              <Button type="submit" loading={loading}>
                Continue
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}

      {!done && step === 'phone' ? (
        <form onSubmit={handlePhoneSubmit} className="flex flex-col gap-gutter-md" noValidate>
          {!session.configured ? <AuthNotice message={describeAuthError('auth_not_configured').message} /> : null}
          <Input
            id={`${headingId}-phone`}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            label="Mobile number"
            placeholder="98765 43210"
            value={phoneInput}
            onChange={(event) => setPhoneInput(event.target.value)}
            hint={
              signedIn
                ? 'We’ll text a 6-digit code to add this number to your account.'
                : 'We’ll text you a 6-digit code. No password needed.'
            }
          />
          {showConsent ? (
            <ConsentFields
              idPrefix={`${headingId}-consent`}
              ageConfirmed={ageConfirmed}
              onAgeConfirmedChange={(next) => {
                setAgeConfirmed(next);
                if (next) setConsentError(null);
              }}
              marketing={marketing}
              onMarketingChange={setMarketing}
              error={consentError}
            />
          ) : null}
          {!signedIn ? <TurnstileWidget onToken={setCaptchaToken} action="checkout_otp" resetSignal={captchaReset} /> : null}
          <AuthAlert message={error} />
          <Button type="submit" loading={loading} disabled={!session.configured || session.status === 'loading'}>
            Send code
          </Button>
        </form>
      ) : null}

      {step === 'code' && target ? (
        <OtpVerifyForm
          idPrefix={`${headingId}-otp`}
          contact={target}
          type={mode}
          sentAt={sentAt}
          onResend={handleResend}
          onVerified={() => completeAccount()}
          onChangeContact={() => {
            setStep('phone');
            setError(null);
          }}
          changeContactLabel="Change number"
          submitLabel="Verify"
        />
      ) : null}

      {step === 'consent' ? (
        <form onSubmit={handleConsentSubmit} className="flex flex-col gap-gutter-md" noValidate>
          <ConsentFields
            idPrefix={`${headingId}-consent2`}
            ageConfirmed={ageConfirmed}
            onAgeConfirmedChange={(next) => {
              setAgeConfirmed(next);
              if (next) setConsentError(null);
            }}
            marketing={marketing}
            onMarketingChange={setMarketing}
            error={consentError}
          />
          <AuthAlert message={error} />
          <Button type="submit" loading={loading}>
            Continue
          </Button>
        </form>
      ) : null}

      {step === 'name' ? (
        <form onSubmit={handleNameSubmit} className="flex flex-col gap-gutter-md" noValidate>
          <Input
            id={`${headingId}-name2`}
            label="Your name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            hint="As it should appear on your order."
          />
          <AuthAlert message={error} />
          <Button type="submit" loading={loading}>
            Continue
          </Button>
        </form>
      ) : null}
    </section>
  );
}
