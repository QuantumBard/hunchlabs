'use client';

import type { FormEvent } from 'react';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Copy, KeyRound, Trash2 } from 'lucide-react';
import { Badge, Button, Input, Modal, OtpInput, StatePanel } from '@hunchlabs/ui';
import { AccountSection, formatDateTime } from '@/components/auth/account-section';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { StepUpPanel } from '@/components/auth/step-up-dialog';
import { isCompleteOtp } from '@/lib/auth-flow';
import { describeAuthError } from '@/lib/session/auth-errors';
import { safeRedirectPath } from '@/lib/session/post-auth-router';
import { refreshMe, useMe } from '@/lib/session/use-me';
import { refreshAccessToken, requireSupabase, useSession } from '@/lib/session/use-session';

/** Plan 01 §7: at most two authenticator apps per account. */
const MAX_TOTP_FACTORS = 2;

interface TotpFactor {
  id: string;
  friendlyName: string | null;
  createdAt: string;
}

interface Enrolment {
  factorId: string;
  qrCode: string;
  secret: string;
}

type FactorsState = { status: 'loading' } | { status: 'ready'; verified: TotpFactor[] } | { status: 'error'; message: string };

async function listTotp(): Promise<{ verified: TotpFactor[]; unverifiedIds: string[] }> {
  const { data, error } = await requireSupabase().auth.mfa.listFactors();
  if (error) throw error;
  const verified = data.totp.map((factor) => ({
    id: factor.id,
    friendlyName: factor.friendly_name ?? null,
    createdAt: factor.created_at,
  }));
  const unverifiedIds = data.all
    .filter((factor) => factor.factor_type === 'totp' && factor.status !== 'verified')
    .map((factor) => factor.id);
  return { verified, unverifiedIds };
}

function qrDataUrl(svg: string): string {
  return svg.startsWith('data:') ? svg : `data:image/svg+xml;utf-8,${encodeURIComponent(svg)}`;
}

function MfaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = safeRedirectPath(searchParams.get('redirect'));
  const wantsEnrol = searchParams.get('enrol') !== null;
  const { me } = useMe();
  const session = useSession();
  // Supabase Auth names the authenticator entry after the account email; phone-only accounts
  // get "Error generating QR Code" (500), so ask for an email first.
  const hasEmail = Boolean(session.user?.email || me?.user?.email || me?.auth.email);
  const [factors, setFactors] = useState<FactorsState>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<TotpFactor | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const autoStarted = useRef(false);

  useEffect(() => {
    let active = true;
    listTotp()
      .then(({ verified }) => {
        if (active) setFactors({ status: 'ready', verified });
      })
      .catch((listError: unknown) => {
        if (active) setFactors({ status: 'error', message: describeAuthError(listError).message });
      });
    return () => {
      active = false;
    };
  }, [version]);

  const verifiedCount = factors.status === 'ready' ? factors.verified.length : 0;
  const canAdd = factors.status === 'ready' && verifiedCount < MAX_TOTP_FACTORS && hasEmail;

  async function startEnrolment() {
    setBusy('enrol');
    setError(null);
    setNotice(null);
    try {
      const supabase = requireSupabase();
      const { unverifiedIds } = await listTotp();
      for (const id of unverifiedIds) {
        await supabase.auth.mfa.unenroll({ factorId: id }).catch(() => undefined);
      }
      const suffix = Date.now().toString(36).slice(-4);
      const { data, error: enrolError } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Authenticator ${verifiedCount + 1} (${suffix})`,
      });
      if (enrolError) throw enrolError;
      setEnrolment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
      setCode('');
    } catch (enrolError) {
      setError(describeAuthError(enrolError).message);
    } finally {
      setBusy(null);
    }
  }

  // `?enrol=totp` (from StepUpDialog or the security page) opens enrolment once.
  const startRef = useRef(startEnrolment);
  useEffect(() => {
    startRef.current = startEnrolment;
  });
  useEffect(() => {
    if (!wantsEnrol || autoStarted.current || factors.status !== 'ready') return;
    if (factors.verified.length >= MAX_TOTP_FACTORS) return;
    const timer = window.setTimeout(() => {
      autoStarted.current = true;
      void startRef.current();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [wantsEnrol, factors]);

  async function verifyEnrolment(value: string) {
    if (!enrolment || !isCompleteOtp(value) || busy) return;
    setBusy('verify');
    setError(null);
    try {
      const { error: verifyError } = await requireSupabase().auth.mfa.challengeAndVerify({
        factorId: enrolment.factorId,
        code: value,
      });
      if (verifyError) throw verifyError;
      setEnrolment(null);
      setCode('');
      await refreshMe();
      setVersion((current) => current + 1);
      if (redirect) {
        router.replace(redirect);
        return;
      }
      setNotice('Authenticator app added. You’ll use it to confirm sensitive changes.');
    } catch (verifyError) {
      setError(describeAuthError(verifyError).message);
      setCode('');
    } finally {
      setBusy(null);
    }
  }

  async function cancelEnrolment() {
    const pending = enrolment;
    setEnrolment(null);
    setCode('');
    if (pending) await requireSupabase().auth.mfa.unenroll({ factorId: pending.factorId }).catch(() => undefined);
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy('remove');
    setError(null);
    try {
      const supabase = requireSupabase();
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel !== 'aal2') {
        setNeedsStepUp(true);
        return;
      }
      const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: removing.id });
      if (removeError) throw removeError;
      setRemoving(null);
      await refreshAccessToken();
      await refreshMe();
      setVersion((current) => current + 1);
      setNotice('Authenticator app removed.');
    } catch (removeError) {
      setError(describeAuthError(removeError).message);
    } finally {
      setBusy(null);
    }
  }

  function handleCodeSubmit(event: FormEvent) {
    event.preventDefault();
    void verifyEnrolment(code);
  }

  const ownsWorkspace = Boolean(me?.memberships.some((membership) => membership.role === 'OWNER'));
  const removingLast = removing !== null && verifiedCount <= 1;

  return (
    <>
      <div className="flex flex-col gap-gutter-xs">
        <Link href="/account/security" className="font-label text-label-sm text-muted hover:text-cloud">
          ← Security
        </Link>
        <h1 className="font-headline text-headline-md text-cloud">Authenticator apps</h1>
        <p className="font-body text-body-md text-muted">
          Use an app such as Google Authenticator, Microsoft Authenticator or 1Password to confirm sensitive changes.
          You can add up to {MAX_TOTP_FACTORS}.
        </p>
      </div>

      <AuthAlert message={error} />
      <AuthNotice message={notice} />

      <AccountSection
        id="mfa-factors"
        title="Your authenticator apps"
        action={
          canAdd && !enrolment ? (
            <Button size="sm" icon={<KeyRound className="w-4 h-4" aria-hidden="true" />} loading={busy === 'enrol'} onClick={() => void startEnrolment()}>
              Add an authenticator app
            </Button>
          ) : null
        }
      >
        {factors.status === 'loading' ? (
          <p className="font-body text-body-md text-muted">Loading…</p>
        ) : factors.status === 'error' ? (
          <AuthAlert message={factors.message} />
        ) : factors.verified.length === 0 ? (
          <p className="font-body text-body-md text-muted">No authenticator app yet.</p>
        ) : (
          <ul className="flex flex-col">
            {factors.verified.map((factor) => (
              <li
                key={factor.id}
                className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm border-t border-slate first:border-t-0"
              >
                <div className="flex flex-col">
                  <span className="font-body text-body-md text-cloud flex items-center gap-gutter-xs">
                    {factor.friendlyName ?? 'Authenticator app'}
                    <Badge tone="success">Active</Badge>
                  </span>
                  <span className="font-label text-label-sm text-muted">Added {formatDateTime(factor.createdAt)}</span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => {
                    setRemoving(factor);
                    setNeedsStepUp(false);
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        {factors.status === 'ready' && !hasEmail && session.status === 'authenticated' ? (
          <p className="font-body text-body-md text-muted">
            Add an email address on your{' '}
            <Link href="/account" className="text-accent-red hover:text-cloud">
              Profile
            </Link>{' '}
            first. Your authenticator app entry is named after it.
          </p>
        ) : null}
        {factors.status === 'ready' && hasEmail && verifiedCount >= MAX_TOTP_FACTORS ? (
          <p className="font-label text-label-sm text-muted">
            You have {MAX_TOTP_FACTORS} authenticator apps. Remove one to add another.
          </p>
        ) : null}
      </AccountSection>

      {enrolment ? (
        <AccountSection
          id="mfa-enrol"
          title="Scan this QR code"
          description="Open your authenticator app, add an account, and scan the code. Then enter the 6-digit code it shows."
        >
          <div className="flex flex-col sm:flex-row gap-gutter-lg">
            <img
              src={qrDataUrl(enrolment.qrCode)}
              alt="QR code to add HunchLabs to your authenticator app"
              width={176}
              height={176}
              className="rounded-sm bg-white p-2 self-start"
            />
            <div className="flex flex-col gap-gutter-sm flex-1 min-w-0">
              <Input
                id="mfa-secret"
                label="Can’t scan? Enter this key instead"
                value={enrolment.secret}
                readOnly
                className="font-mono"
              />
              <Button
                size="sm"
                variant="ghost"
                className="self-start"
                icon={<Copy className="w-4 h-4" aria-hidden="true" />}
                onClick={() => void navigator.clipboard?.writeText(enrolment.secret).then(() => setNotice('Key copied.'))}
              >
                Copy key
              </Button>
            </div>
          </div>
          <form onSubmit={handleCodeSubmit} className="flex flex-col gap-gutter-sm" noValidate>
            <OtpInput
              value={code}
              onChange={(next) => {
                setCode(next);
                if (isCompleteOtp(next)) void verifyEnrolment(next);
              }}
              disabled={busy === 'verify'}
            />
            <div className="flex flex-wrap gap-gutter-sm">
              <Button type="submit" loading={busy === 'verify'} disabled={!isCompleteOtp(code)}>
                Verify and turn on
              </Button>
              <Button type="button" variant="ghost" onClick={() => void cancelEnrolment()}>
                Cancel
              </Button>
            </div>
          </form>
        </AccountSection>
      ) : null}

      <Modal
        open={removing !== null}
        onClose={() => {
          setRemoving(null);
          setNeedsStepUp(false);
        }}
        title="Remove this authenticator app?"
        description={
          removingLast
            ? 'This is your only authenticator app. Two-step verification will be turned off.'
            : 'You can still use your other authenticator app.'
        }
        maxWidthClass="max-w-md"
      >
        {removingLast && ownsWorkspace ? (
          <p role="alert" className="font-body text-body-md text-cloud rounded-sm border border-warning bg-warning/10 p-gutter-sm">
            You own a workspace. Owners need an authenticator app to publish batches and manage payouts, so those
            actions will be blocked until you add one again.
          </p>
        ) : null}
        {needsStepUp ? (
          <StepUpPanel
            action="Remove an authenticator app"
            onVerified={() => {
              setNeedsStepUp(false);
              void confirmRemove();
            }}
            onCancel={() => setNeedsStepUp(false)}
          />
        ) : (
          <div className="flex flex-wrap gap-gutter-sm">
            <Button variant="destructive" loading={busy === 'remove'} onClick={() => void confirmRemove()}>
              Remove
            </Button>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}

export default function AccountMfaPage() {
  return (
    <Suspense fallback={<StatePanel kind="loading" title="Loading authenticator apps" description="" />}>
      <MfaContent />
    </Suspense>
  );
}
