'use client';

import type { FormEvent } from 'react';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Laptop, ShieldCheck, Smartphone } from 'lucide-react';
import type { AuthIdentityListDto, AuthSessionDto, AuthSessionListDto, MeDto } from '@hunchlabs/contracts';
import { Badge, Button, StatePanel } from '@hunchlabs/ui';
import { AccountSection, formatDateTime } from '@/components/auth/account-section';
import { AuthAlert, AuthNotice } from '@/components/auth/auth-nav';
import { GoogleMark } from '@/components/auth/auth-forms';
import { OtpVerifyForm } from '@/components/auth/otp-verify-form';
import { PasswordField } from '@/components/auth/password-field';
import { useAccountResource } from '@/components/auth/use-account-resource';
import { ApiError } from '@/lib/session/api';
import { describeAuthError, PASSWORD_HINT, passwordProblem, sanitiseErrorCode } from '@/lib/session/auth-errors';
import { safeRedirectPath, withQuery } from '@/lib/session/post-auth-router';
import { useMe } from '@/lib/session/use-me';
import { requireSupabase, signOut } from '@/lib/session/use-session';

function describeDevice(userAgent: string | null): { label: string; mobile: boolean } {
  if (!userAgent) return { label: 'Unknown device', mobile: false };
  const ua = userAgent.toLowerCase();
  const mobile = /iphone|android|mobile|ipad/.test(ua);
  const browser = ua.includes('edg/')
    ? 'Edge'
    : ua.includes('chrome/')
      ? 'Chrome'
      : ua.includes('firefox/')
        ? 'Firefox'
        : ua.includes('safari/')
          ? 'Safari'
          : 'Browser';
  const os = ua.includes('android')
    ? 'Android'
    : /iphone|ipad/.test(ua)
      ? 'iOS'
      : ua.includes('mac os')
        ? 'macOS'
        : ua.includes('windows')
          ? 'Windows'
          : ua.includes('linux')
            ? 'Linux'
            : '';
  return { label: os ? `${browser} on ${os}` : browser, mobile };
}

const PROVIDER_LABELS: Record<string, string> = {
  phone: 'Mobile number (one-time code)',
  email: 'Email (code or password)',
  google: 'Google',
};

function PasswordSection({ me }: { me: MeDto }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nonceSentAt, setNonceSentAt] = useState<number | null>(null);
  const hasEmail = Boolean(me.user?.email ?? me.auth.email);

  async function update(nonce?: string) {
    const supabase = requireSupabase();
    const { error: updateError } = await supabase.auth.updateUser(nonce ? { password, nonce } : { password });
    if (updateError) throw updateError;
    setPassword('');
    setConfirm('');
    setNonceSentAt(null);
    setNotice('Password saved. Use it with your email on the sign-in page.');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirm) {
      setError('The two passwords don’t match.');
      return;
    }
    setSaving(true);
    try {
      await update();
    } catch (updateError) {
      const friendly = describeAuthError(updateError);
      if (friendly.action === 'reauth') {
        try {
          const { error: reauthError } = await requireSupabase().auth.reauthenticate();
          if (reauthError) throw reauthError;
          setNonceSentAt(Date.now());
        } catch (reauthError) {
          setError(describeAuthError(reauthError).message);
        }
      } else {
        setError(friendly.message);
      }
    } finally {
      setSaving(false);
    }
  }

  if (!hasEmail) {
    return (
      <AccountSection id="security-password" title="Password">
        <p className="font-body text-body-md text-muted">
          Passwords work with email sign-in. Add an email on your{' '}
          <Link href="/account" className="text-accent-red hover:text-cloud">
            Profile
          </Link>{' '}
          to set one. Until then you sign in with a one-time code.
        </p>
      </AccountSection>
    );
  }

  return (
    <AccountSection
      id="security-password"
      title="Password"
      description="Optional. You can always sign in with a one-time code instead."
    >
      {nonceSentAt !== null ? (
        <OtpVerifyForm
          idPrefix="password-nonce"
          contact={me.user?.email ?? me.auth.email ?? ''}
          type="email"
          sentAt={nonceSentAt}
          description="For your security, enter the 6-digit code we just sent you to confirm this change."
          verify={async (code) => {
            await update(code);
            return null;
          }}
          onVerified={() => undefined}
          onResend={async () => {
            const { error: reauthError } = await requireSupabase().auth.reauthenticate();
            if (reauthError) throw reauthError;
            setNonceSentAt(Date.now());
          }}
          submitLabel="Confirm"
        />
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm" noValidate>
          <PasswordField
            id="security-new-password"
            label="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            hint={PASSWORD_HINT}
          />
          <PasswordField
            id="security-confirm-password"
            label="Confirm new password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
          />
          <AuthAlert message={error} />
          <Button type="submit" loading={saving} className="self-start">
            Save password
          </Button>
        </form>
      )}
      <AuthNotice message={notice} />
    </AccountSection>
  );
}

function SessionRow({ session }: { session: AuthSessionDto }) {
  const device = describeDevice(session.userAgent);
  const Icon = device.mobile ? Smartphone : Laptop;
  return (
    <li className="flex items-start gap-gutter-sm py-gutter-sm border-t border-slate first:border-t-0">
      <Icon className="w-5 h-5 text-muted shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="font-body text-body-md text-cloud flex flex-wrap items-center gap-gutter-xs">
          {device.label}
          {session.current ? <Badge tone="success">This device</Badge> : null}
          {session.aal === 'aal2' ? <Badge tone="neutral">2-step verified</Badge> : null}
        </span>
        <span className="font-label text-label-sm text-muted">
          Signed in {formatDateTime(session.createdAt)} · Last active {formatDateTime(session.refreshedAt ?? session.createdAt)}
          {session.ipCoarse ? ` · ${session.ipCoarse}` : ''}
        </span>
      </div>
    </li>
  );
}

function SecurityContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const enrol = searchParams.get('enrol');
  const redirect = safeRedirectPath(searchParams.get('redirect'));
  const linkError = sanitiseErrorCode(searchParams.get('error'));
  const { me, status, error: meError, refresh } = useMe();
  const [version, setVersion] = useState(0);
  const sessions = useAccountResource<AuthSessionListDto>('/me/sessions', version);
  const identities = useAccountResource<AuthIdentityListDto>('/me/identities', version);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(linkError ? describeAuthError(linkError).message : null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (enrol === 'totp') router.replace(withQuery('/account/security/mfa', { enrol: 'totp', redirect }));
  }, [enrol, redirect, router]);

  if (enrol === 'totp') return <StatePanel kind="loading" title="Opening authenticator setup" description="" />;

  if (!me) {
    return status === 'error' ? (
      <StatePanel
        kind="error"
        title="We couldn’t load your security settings"
        description={meError ? describeAuthError(meError).message : 'Please try again.'}
        actionLabel="Try again"
        onAction={() => void refresh()}
      />
    ) : (
      <StatePanel kind="loading" title="Loading security settings" description="" />
    );
  }

  const owner = me.memberships.some((membership) => membership.role === 'OWNER');

  async function signOutOthers() {
    setBusy('others');
    setError(null);
    setNotice(null);
    try {
      await signOut('others');
      setNotice('Signed out of all other devices.');
      setVersion((value) => value + 1);
    } catch (signOutError) {
      setError(describeAuthError(signOutError).message);
    } finally {
      setBusy(null);
    }
  }

  async function signOutEverywhere() {
    setBusy('global');
    try {
      await signOut('global');
    } finally {
      router.replace('/auth/signin');
    }
  }

  async function linkGoogle() {
    setBusy('link');
    setError(null);
    try {
      const { error: linkIdentityError } = await requireSupabase().auth.linkIdentity({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback?next=%2Faccount%2Fsecurity` },
      });
      if (linkIdentityError) throw linkIdentityError;
    } catch (linkIdentityError) {
      setError(describeAuthError(linkIdentityError).message);
      setBusy(null);
    }
  }

  async function unlink(provider: string) {
    setBusy(`unlink:${provider}`);
    setError(null);
    setNotice(null);
    try {
      const supabase = requireSupabase();
      const { data, error: listError } = await supabase.auth.getUserIdentities();
      if (listError) throw listError;
      const identity = data.identities.find((candidate) => candidate.provider === provider);
      if (!identity) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Not linked.' });
      const { error: unlinkError } = await supabase.auth.unlinkIdentity(identity);
      if (unlinkError) throw unlinkError;
      setNotice(`${PROVIDER_LABELS[provider] ?? provider} removed.`);
      setVersion((value) => value + 1);
    } catch (unlinkError) {
      setError(describeAuthError(unlinkError).message);
    } finally {
      setBusy(null);
    }
  }

  const identityList = identities.status === 'ready' ? identities.data : null;
  const hasGoogle = Boolean(identityList?.identities.some((identity) => identity.provider === 'google'));

  return (
    <>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-cloud">Security</h1>
        <p className="font-body text-body-md text-muted">Sign-in methods, two-step verification and devices.</p>
      </div>

      <AuthAlert message={error} />
      <AuthNotice message={notice} />

      <AccountSection
        id="security-mfa"
        title="Two-step verification"
        description="An authenticator app adds a second check for sensitive changes."
        action={
          <Badge tone={me.session.mfaEnrolled ? 'success' : 'warning'} dot>
            {me.session.mfaEnrolled ? 'On' : 'Off'}
          </Badge>
        }
      >
        {owner && !me.session.mfaEnrolled ? (
          <p className="font-body text-body-md text-muted">
            You own a workspace. Owners need an authenticator app before publishing a batch or receiving payouts.
          </p>
        ) : null}
        <Link
          href={withQuery('/account/security/mfa', { redirect })}
          className="self-start inline-flex items-center gap-gutter-xs font-label text-label-lg text-accent-red hover:text-cloud"
        >
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          {me.session.mfaEnrolled ? 'Manage authenticator apps' : 'Set up an authenticator app'}
        </Link>
      </AccountSection>

      <PasswordSection me={me} />

      <AccountSection
        id="security-identities"
        title="Connected sign-in methods"
        description="Ways you can sign in to this account."
        action={
          !hasGoogle && identityList ? (
            <Button size="sm" variant="secondary" icon={<GoogleMark />} loading={busy === 'link'} onClick={() => void linkGoogle()}>
              Link Google
            </Button>
          ) : null
        }
      >
        {identities.status === 'loading' ? (
          <p className="font-body text-body-md text-muted">Loading…</p>
        ) : identities.status === 'error' ? (
          <AuthAlert message={describeAuthError(identities.error).message} />
        ) : (
          <ul className="flex flex-col">
            {identities.data.identities.map((identity) => (
              <li
                key={identity.provider}
                className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm border-t border-slate first:border-t-0"
              >
                <div className="flex flex-col">
                  <span className="font-body text-body-md text-cloud">
                    {PROVIDER_LABELS[identity.provider] ?? identity.provider}
                  </span>
                  <span className="font-label text-label-sm text-muted">
                    Added {formatDateTime(identity.createdAt)} · Last used {formatDateTime(identity.lastSignInAt)}
                  </span>
                </div>
                {identities.data.canUnlink && identity.provider === 'google' ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === `unlink:${identity.provider}`}
                    onClick={() => void unlink(identity.provider)}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </AccountSection>

      <AccountSection
        id="security-sessions"
        title="Where you’re signed in"
        description="Sign out of devices you don’t recognise."
      >
        {sessions.status === 'loading' ? (
          <p className="font-body text-body-md text-muted">Loading…</p>
        ) : sessions.status === 'error' ? (
          <AuthAlert message={describeAuthError(sessions.error).message} />
        ) : (
          <>
            <ul className="flex flex-col">
              {sessions.data.sessions.map((session) => (
                <SessionRow key={session.sessionId} session={session} />
              ))}
            </ul>
            {!sessions.data.complete ? (
              <p className="font-label text-label-sm text-muted">
                Only this device is listed here. “Sign out other devices” still ends every other session.
              </p>
            ) : null}
          </>
        )}
        <div className="flex flex-wrap gap-gutter-sm">
          <Button size="sm" variant="secondary" loading={busy === 'others'} onClick={() => void signOutOthers()}>
            Sign out other devices
          </Button>
          <Button size="sm" variant="destructive" loading={busy === 'global'} onClick={() => void signOutEverywhere()}>
            Sign out everywhere
          </Button>
        </div>
      </AccountSection>
    </>
  );
}

export default function AccountSecurityPage() {
  return (
    <Suspense fallback={<StatePanel kind="loading" title="Loading security settings" description="" />}>
      <SecurityContent />
    </Suspense>
  );
}
