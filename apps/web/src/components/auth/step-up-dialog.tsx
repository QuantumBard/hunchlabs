'use client';

/**
 * MFA step-up (Plan 01 §7.2): raises the session to `aal2` with a verified TOTP factor
 * (`mfa.challengeAndVerify`), then hands back the new access token. Without a verified factor it
 * links to `/account/security?enrol=totp&redirect=<current page>`.
 *
 * `useStepUpAction()` wraps an API call: on `401 STEP_UP_REQUIRED` it opens the dialog and
 * retries once with the stepped-up token.
 */
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { Button, Modal, OtpInput } from '@hunchlabs/ui';
import { AuthAlert } from '@/components/auth/auth-nav';
import { isCompleteOtp } from '@/lib/auth-flow';
import { ApiError, hasApiErrorCode } from '@/lib/session/api';
import { describeAuthError } from '@/lib/session/auth-errors';
import { withQuery } from '@/lib/session/post-auth-router';
import { getAccessToken, requireSupabase } from '@/lib/session/use-session';

export class StepUpCancelledError extends Error {
  constructor() {
    super('Verification was cancelled.');
    this.name = 'StepUpCancelledError';
  }
}

export function isStepUpCancelled(error: unknown): error is StepUpCancelledError {
  return error instanceof StepUpCancelledError;
}

/** `401 STEP_UP_REQUIRED` (details: `stepUpRequiredDetailsSchema`) or `MFA_REQUIRED`. */
export function isStepUpRequired(error: unknown): error is ApiError {
  return hasApiErrorCode(error, 'STEP_UP_REQUIRED', 'MFA_REQUIRED');
}

/** First verified TOTP factor id, or `null`. */
export async function findVerifiedTotpFactor(): Promise<string | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  const factor = data.totp.find((candidate) => candidate.status === 'verified');
  return factor?.id ?? null;
}

/** Verifies a TOTP code for `factorId`; resolves to the new (aal2) access token. */
export async function verifyTotp(factorId: string, code: string): Promise<string> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
  const token = await getAccessToken();
  if (!token) throw new ApiError({ status: 401, code: 'AUTH_REQUIRED', message: 'Sign in to continue.' });
  return token;
}

export function enrolTotpHref(redirect: string): string {
  return withQuery('/account/security', { enrol: 'totp', redirect });
}

type PanelState = 'loading' | 'ready' | 'no_factor' | 'error';

export interface StepUpPanelProps {
  action?: string | undefined;
  onVerified: (accessToken: string) => void;
  onCancel?: (() => void) | undefined;
  /** Where enrolment returns to; defaults to the current page. */
  returnTo?: string | undefined;
}

export function StepUpPanel({ action, onVerified, onCancel, returnTo }: StepUpPanelProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [state, setState] = useState<PanelState>('loading');
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    findVerifiedTotpFactor()
      .then((id) => {
        if (!active) return;
        setFactorId(id);
        setState(id ? 'ready' : 'no_factor');
      })
      .catch((listError: unknown) => {
        if (!active) return;
        setError(describeAuthError(listError).message);
        setState('error');
      });
    return () => {
      active = false;
    };
  }, []);

  const search = searchParams.toString();
  const here = returnTo ?? `${pathname}${search ? `?${search}` : ''}`;

  async function submit(value: string) {
    if (!factorId || !isCompleteOtp(value) || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const token = await verifyTotp(factorId, value);
      onVerified(token);
    } catch (verifyError) {
      setError(describeAuthError(verifyError).message);
      setCode('');
    } finally {
      setVerifying(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(code);
  }

  if (state === 'loading') {
    return <p className="font-body text-body-md text-muted">Checking your authenticator app…</p>;
  }

  if (state === 'no_factor') {
    return (
      <div className="flex flex-col gap-gutter-md">
        <p className="font-body text-body-md text-muted">
          {action ? `To ${action}, you need` : 'This action needs'} an authenticator app (two-step verification).
          Set one up, then come back to finish.
        </p>
        <div className="flex flex-wrap gap-gutter-sm">
          <Link
            href={enrolTotpHref(here)}
            className="inline-flex items-center justify-center min-h-[44px] rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg font-label text-label-lg hover:bg-signal-red"
          >
            Set up an authenticator app
          </Link>
          {onCancel ? (
            <Button variant="ghost" onClick={onCancel}>
              Not now
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
      <div className="flex items-start gap-gutter-sm">
        <ShieldCheck className="w-5 h-5 text-accent-red shrink-0 mt-0.5" aria-hidden="true" />
        <p className="font-body text-body-md text-muted">
          {action ? `To ${action.charAt(0).toLowerCase()}${action.slice(1)}, enter` : 'Enter'} the 6-digit code from
          your authenticator app.
        </p>
      </div>
      {state === 'ready' ? (
        <OtpInput
          value={code}
          onChange={(next) => {
            setCode(next);
            if (isCompleteOtp(next)) void submit(next);
          }}
          disabled={verifying}
        />
      ) : null}
      <AuthAlert message={error} />
      <div className="flex flex-wrap gap-gutter-sm">
        <Button type="submit" loading={verifying} disabled={state !== 'ready' || !isCompleteOtp(code)}>
          Verify
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export interface StepUpDialogProps {
  open: boolean;
  /** Short description of what is being confirmed, e.g. "Remove an admin". */
  action?: string | undefined;
  onVerified: (accessToken: string) => void;
  onCancel: () => void;
}

export function StepUpDialog({ open, action, onVerified, onCancel }: StepUpDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Confirm it’s you"
      description="Owners and admins confirm sensitive changes with their authenticator app."
      maxWidthClass="max-w-md"
    >
      {open ? <StepUpPanel action={action} onVerified={onVerified} onCancel={onCancel} /> : null}
    </Modal>
  );
}

interface PendingStepUp {
  action?: string | undefined;
  resolve: (accessToken: string) => void;
  reject: (error: unknown) => void;
}

/**
 * `const { run, dialog } = useStepUpAction();` then
 * `await run((token) => apiRequest(path, { method: 'DELETE', accessToken: token }), 'Remove an admin')`
 * and render `{dialog}`. Rejects with {@link StepUpCancelledError} when the user cancels.
 */
export function useStepUpAction() {
  const [pending, setPending] = useState<PendingStepUp | null>(null);

  async function run<T>(fn: (accessToken: string) => Promise<T>, action?: string): Promise<T> {
    const token = await getAccessToken();
    if (!token) throw new ApiError({ status: 401, code: 'AUTH_REQUIRED', message: 'Sign in to continue.' });
    try {
      return await fn(token);
    } catch (error) {
      if (!isStepUpRequired(error)) throw error;
      const stepped = await new Promise<string>((resolve, reject) => setPending({ action, resolve, reject }));
      return fn(stepped);
    }
  }

  const dialog = (
    <StepUpDialog
      open={pending !== null}
      action={pending?.action}
      onVerified={(accessToken) => {
        pending?.resolve(accessToken);
        setPending(null);
      }}
      onCancel={() => {
        pending?.reject(new StepUpCancelledError());
        setPending(null);
      }}
    />
  );

  return { run, dialog };
}
