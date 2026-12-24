'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { isStepUpRequired } from '@hunchlabs/api-client';
import { StepUpDialog } from '@/components/auth/step-up-dialog';

interface Pending {
  action: string;
  retry: () => void;
  cancel: () => void;
}

export interface StepUpGuard {
  /**
   * Runs `run()`; on 401 `STEP_UP_REQUIRED` shows auth's step-up dialog (TOTP, or a link to enrol
   * one) and retries after the person verifies. Resolves `undefined` if they cancel. Other errors
   * are re-thrown.
   */
  guard: <T>(action: string, run: () => Promise<T>) => Promise<T | undefined>;
  /** Render once in the component that calls `guard`. */
  dialog: ReactNode;
}

export function useStepUp(): StepUpGuard {
  const [pending, setPending] = useState<Pending | null>(null);

  const guard = useCallback(<T,>(action: string, run: () => Promise<T>): Promise<T | undefined> => {
    const attempt = (): Promise<T | undefined> =>
      run().catch((error: unknown) => {
        if (!isStepUpRequired(error)) throw error;
        return new Promise<T | undefined>((resolve, reject) => {
          setPending({
            action,
            retry: () => {
              setPending(null);
              attempt().then(resolve, reject);
            },
            cancel: () => {
              setPending(null);
              resolve(undefined);
            },
          });
        });
      });
    return attempt();
  }, []);

  // Auth's dialog raises the session to aal2; the retry then reads the stepped-up token.
  const dialog = pending ? <StepUpDialog open action={pending.action} onVerified={() => pending.retry()} onCancel={pending.cancel} /> : null;

  return { guard, dialog };
}
