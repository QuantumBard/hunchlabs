'use client';

import { Button, CheckboxField, Input } from '@hunchlabs/ui';
import { useActionState } from 'react';

import { activateStaff, type ActivateState } from './actions';

const INITIAL: ActivateState = { message: null };

export function ActivateForm({
  step,
  next,
  versions,
}: {
  step: 'bootstrap' | 'consent';
  next: string;
  versions: ReadonlyArray<{ purpose: string; currentVersion: string }>;
}) {
  const [state, submit, pending] = useActionState(activateStaff, INITIAL);
  const versionOf = (purpose: string) => versions.find((item) => item.purpose === purpose)?.currentVersion ?? 'current';
  return (
    <form action={submit} className="flex flex-col gap-gutter-md">
      <input type="hidden" name="next" value={next} />
      {step === 'bootstrap' ? <Input id="activate-name" name="name" label="Your name (shown to other staff)" autoComplete="name" maxLength={160} /> : null}
      <CheckboxField id="activate-terms" name="terms" label={`I accept the Terms of Service (${versionOf('terms_of_service')})`} />
      <CheckboxField id="activate-privacy" name="privacy" label={`I have read the Privacy Notice (${versionOf('privacy_notice')})`} />
      {step === 'bootstrap' ? <CheckboxField id="activate-age" name="age" label="I am 18 or older" /> : null}
      {state.message ? (
        <p role="alert" className="font-label text-label-sm text-accent-red">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" loading={pending}>
        {step === 'bootstrap' ? 'Activate staff access' : 'Accept and continue'}
      </Button>
    </form>
  );
}
