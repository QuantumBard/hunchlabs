'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Building2, Mail } from 'lucide-react';
import type { InvitationAcceptedDto, InvitationPreviewDto } from '@hunchlabs/contracts';
import { Badge, Button, Card } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { AuthCardFallback } from '@/components/auth/auth-card-fallback';
import { maskContact } from '@/lib/auth-flow';
import { ApiError, apiRequest, hasApiErrorCode, toApiError } from '@/lib/session/api';
import { describeAuthError } from '@/lib/session/auth-errors';
import { needsBootstrap } from '@/lib/session/bootstrap';
import {
  browserCookies,
  clearInviteCookie,
  isInviteToken,
  readInviteToken,
  rememberLastOrganisation,
  setInviteCookie,
} from '@/lib/session/cookies';
import { withQuery, workspaceHref } from '@/lib/session/post-auth-router';
import { useMe } from '@/lib/session/use-me';
import { useIsClient } from '@/lib/session/use-pending-verification';
import { getAccessToken, signOut, useSession } from '@/lib/session/use-session';

type PreviewState =
  | { status: 'loading' }
  | { status: 'ready'; data: InvitationPreviewDto }
  | { status: 'error'; error: ApiError };

interface Mismatch {
  invited: string;
  signedInAs: string;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function detail(error: ApiError, key: string): string | null {
  const value = error.details?.[key];
  return typeof value === 'string' && value ? value : null;
}

function previewErrorCopy(error: ApiError): { title: string; body: string } {
  if (error.status === 404 || error.code === 'NOT_FOUND') {
    return {
      title: 'We couldn’t find this invitation',
      body: 'Check that you opened the full link from the email, or ask the team to send a new one.',
    };
  }
  if (error.code === 'INVITE_EXPIRED') {
    return { title: 'This invitation can’t be used', body: describeAuthError(error).message };
  }
  return { title: 'We couldn’t check this invitation', body: describeAuthError(error).message };
}

function InviteContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isClient = useIsClient();
  const session = useSession();
  const { me, status: meStatus } = useMe();
  const urlToken = searchParams.get('token');
  const token = isInviteToken(urlToken) ? urlToken : isClient ? readInviteToken(browserCookies()) : null;

  const [preview, setPreview] = useState<PreviewState>({ status: 'loading' });
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<Mismatch | null>(null);
  const [needsEmail, setNeedsEmail] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest<InvitationPreviewDto>('/invitations/preview', { query: { token } })
      .then((data) => {
        if (active) setPreview({ status: 'ready', data });
      })
      .catch((previewError: unknown) => {
        if (active) setPreview({ status: 'error', error: toApiError(previewError) });
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (token && session.status === 'unauthenticated') setInviteCookie(token);
  }, [token, session.status]);

  if (!isClient) return <AuthCardFallback label="Checking your invitation…" />;

  if (!token) {
    return (
      <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
        <h1 className="font-headline text-headline-md text-cloud">This invitation link is incomplete</h1>
        <p className="font-body text-body-md text-muted">
          Open the full link from your invitation email, or ask the team to send a new one.
        </p>
        <Link href="/" className="self-start font-label text-label-sm text-accent-red hover:text-cloud">
          Go to HunchLabs
        </Link>
      </Card>
    );
  }

  const inviteToken = token;
  const returnPath = withQuery('/auth/invite', { token: inviteToken });

  async function accept() {
    setAccepting(true);
    setError(null);
    setMismatch(null);
    setNeedsEmail(false);
    try {
      const accessToken = await getAccessToken();
      const result = await apiRequest<InvitationAcceptedDto>('/invitations/accept', {
        method: 'POST',
        accessToken,
        body: { token: inviteToken },
      });
      clearInviteCookie();
      rememberLastOrganisation(result.organisationSlug);
      // Full navigation: every `/v1/me` cache (ours and the workspace's) must see the new membership.
      window.location.assign(workspaceHref(result.organisationSlug));
    } catch (acceptError) {
      if (hasApiErrorCode(acceptError, 'INVITE_EMAIL_MISMATCH')) {
        setMismatch({
          invited:
            detail(acceptError, 'invitedEmailMasked') ??
            (preview.status === 'ready' ? preview.data.emailMasked : 'the invited email'),
          signedInAs: detail(acceptError, 'signedInAsMasked') ?? 'another account',
        });
      } else if (hasApiErrorCode(acceptError, 'EMAIL_VERIFICATION_REQUIRED')) {
        setNeedsEmail(true);
      } else if (hasApiErrorCode(acceptError, 'CONSENT_REQUIRED', 'CONSENT_VERSION_MISMATCH', 'ACCOUNT_NOT_PROVISIONED')) {
        router.push(withQuery('/onboarding/consent', { redirect: returnPath }));
      } else if (hasApiErrorCode(acceptError, 'INVITE_EXPIRED', 'NOT_FOUND')) {
        clearInviteCookie();
        setPreview({ status: 'error', error: acceptError });
      } else {
        setError(describeAuthError(acceptError).message);
      }
    } finally {
      setAccepting(false);
    }
  }

  async function switchAccount() {
    setInviteCookie(inviteToken);
    await signOut('local');
    router.push(withQuery('/auth/signin', { redirect: returnPath }));
  }

  if (preview.status === 'loading') return <AuthCardFallback label="Checking your invitation…" />;

  if (preview.status === 'error') {
    const copy = previewErrorCopy(preview.error);
    return (
      <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
        <h1 className="font-headline text-headline-md text-cloud">{copy.title}</h1>
        <p className="font-body text-body-md text-muted">{copy.body}</p>
        <Link href="/" className="self-start font-label text-label-sm text-accent-red hover:text-cloud">
          Go to HunchLabs
        </Link>
      </Card>
    );
  }

  const invitation = preview.data;
  const signedInAs = me?.user?.email ?? me?.auth.email ?? me?.user?.phone ?? me?.auth.phone ?? null;

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <Badge tone="primary" className="self-start">
          Team invitation
        </Badge>
        <h1 className="font-headline text-headline-md text-cloud">Join {invitation.organisationName}</h1>
        <p className="font-body text-body-md text-muted">
          You’ve been invited as <strong className="text-cloud">{invitation.roleLabel}</strong>. This invitation
          expires on {formatDate(invitation.expiresAt)}.
        </p>
      </div>

      <div className="rounded-sm border border-slate bg-obsidian p-gutter-md flex flex-col gap-gutter-xs font-body text-body-md">
        <span className="flex items-center gap-gutter-xs text-cloud">
          <Building2 className="w-4 h-4 text-accent-red" aria-hidden="true" />
          {invitation.organisationName}
        </span>
        <span className="flex items-center gap-gutter-xs text-muted">
          <Mail className="w-4 h-4 text-accent-red" aria-hidden="true" />
          Sent to {invitation.emailMasked}
        </span>
      </div>

      {session.status === 'unauthenticated' ? (
        <>
          <p className="font-body text-body-md text-muted">
            Sign in or create an account with <strong className="text-cloud">{invitation.emailMasked}</strong> to
            accept.
          </p>
          <div className="flex flex-col sm:flex-row gap-gutter-sm">
            <Link
              href={withQuery('/auth/signin', { redirect: returnPath })}
              className="inline-flex flex-1 items-center justify-center min-h-[44px] rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg font-label text-label-lg hover:bg-signal-red"
            >
              Sign in to accept
            </Link>
            <Link
              href={withQuery('/auth/signup', { redirect: returnPath })}
              className="inline-flex flex-1 items-center justify-center min-h-[44px] rounded-full border border-slate text-cloud px-gutter-lg font-label text-label-lg hover:border-accent-red"
            >
              Create account
            </Link>
          </div>
        </>
      ) : session.status === 'loading' || meStatus === 'loading' ? (
        <p className="font-body text-body-md text-muted">Checking your account…</p>
      ) : me && needsBootstrap(me) ? (
        <>
          <p className="font-body text-body-md text-muted">Finish setting up your account first.</p>
          <Link
            href={withQuery('/onboarding/consent', { redirect: returnPath })}
            className="self-start inline-flex items-center justify-center min-h-[44px] rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg font-label text-label-lg hover:bg-signal-red"
          >
            Continue
          </Link>
        </>
      ) : (
        <>
          {signedInAs ? (
            <p className="font-body text-body-md text-muted">
              Signed in as <strong className="text-cloud">{maskContact(signedInAs)}</strong>
            </p>
          ) : null}

          {mismatch ? (
            <div role="alert" className="rounded-sm border border-error bg-primary-container p-gutter-md flex flex-col gap-gutter-sm">
              <p className="font-body text-body-md text-on-primary-container">
                This invitation is for <strong>{mismatch.invited}</strong>, but you’re signed in as{' '}
                <strong>{mismatch.signedInAs}</strong>.
              </p>
              <Button variant="secondary" size="sm" className="self-start" onClick={() => void switchAccount()}>
                Switch account
              </Button>
            </div>
          ) : null}

          {needsEmail ? (
            <div role="alert" className="rounded-sm border border-slate bg-obsidian p-gutter-md flex flex-col gap-gutter-sm">
              <p className="font-body text-body-md text-muted">
                Add and verify <strong className="text-cloud">{invitation.emailMasked}</strong> on your account,
                then open this link again.
              </p>
              <Link href="/account" className="self-start font-label text-label-sm text-accent-red hover:text-cloud">
                Go to Account → Profile
              </Link>
            </div>
          ) : null}

          <AuthAlert message={error} />

          <Button loading={accepting} onClick={() => void accept()} className="w-full">
            Accept invitation
          </Button>
          <button
            type="button"
            onClick={() => void switchAccount()}
            className="self-center font-label text-label-sm text-muted hover:text-cloud"
          >
            Use a different account
          </button>
        </>
      )}
    </Card>
  );
}

export default function InvitePage() {
  return (
    <Suspense fallback={<AuthCardFallback label="Checking your invitation…" />}>
      <InviteContent />
    </Suspense>
  );
}
