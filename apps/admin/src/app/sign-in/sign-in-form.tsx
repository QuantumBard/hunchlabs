'use client';

import { Button, Input } from '@hunchlabs/ui';
import { useActionState } from 'react';

import { type EmailStepState, requestEmailCode, startGoogleSignIn, verifyEmailCode } from './actions';

export function SignInForm({ next, workspaceDomain, devEmailSignIn }: { next: string; workspaceDomain: string | null; devEmailSignIn: boolean }) {
  return (
    <div className="flex flex-col gap-gutter-lg">
      <form action={startGoogleSignIn} className="flex flex-col gap-gutter-sm">
        <input type="hidden" name="next" value={next} />
        <Button type="submit" size="lg">
          Continue with Google
        </Button>
        <p className="font-label text-label-sm text-muted">
          {workspaceDomain ? `Use your @${workspaceDomain} Google Workspace account.` : 'Use your HunchLabs Google Workspace account.'} You will set up an
          authenticator app on first sign-in.
        </p>
      </form>
      {devEmailSignIn ? <DevEmailSignIn next={next} /> : null}
    </div>
  );
}

const INITIAL: EmailStepState = { step: 'email', email: '', message: null };

/** Local stack only (Google is off there); the server refuses it in hosted environments. */
function DevEmailSignIn({ next }: { next: string }) {
  const [requested, request, requesting] = useActionState(requestEmailCode, INITIAL);
  const [verified, verify, verifying] = useActionState(verifyEmailCode, INITIAL);
  const state = verified.message ? verified : requested;
  const step = verified.step === 'code' || requested.step === 'code' ? 'code' : 'email';
  return (
    <section aria-label="Local development sign-in" className="flex flex-col gap-gutter-sm rounded-md border border-dashed border-warning/70 p-gutter-md">
      <p className="font-label text-label-sm text-warning">Local development only: e-mail code via the local Supabase stack.</p>
      {step === 'email' ? (
        <form action={request} className="flex flex-col gap-gutter-sm">
          <Input id="dev-email" name="email" type="email" label="Staff e-mail" required defaultValue={state.email} autoComplete="email" />
          <Button type="submit" variant="secondary" loading={requesting}>
            Send code
          </Button>
        </form>
      ) : (
        <form action={verify} className="flex flex-col gap-gutter-sm">
          <input type="hidden" name="email" value={requested.email} />
          <input type="hidden" name="next" value={next} />
          <Input
            id="dev-code"
            name="code"
            label={`Code sent to ${requested.email}`}
            hint="The 6-digit code, or the confirmation link from the local mail catcher (default templates send a link)."
            required
            autoComplete="one-time-code"
          />
          <Button type="submit" variant="secondary" loading={verifying}>
            Verify and continue
          </Button>
        </form>
      )}
      {state.message ? (
        <p role="status" className="font-label text-label-sm text-muted">
          {state.message}
        </p>
      ) : null}
    </section>
  );
}
