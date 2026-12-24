'use client';

import { Button, Modal, OtpInput } from '@hunchlabs/ui';
import { useState } from 'react';

import { supabaseBrowser } from '@/lib/supabase/client';

/**
 * Step-up (Plan 01 §7.2): ⬆ actions need a TOTP check from the last 5 minutes. Verifying here
 * refreshes the session cookie with a new `totp` amr entry; the caller then retries.
 */
export function StepUpDialog({ open, onClose, onVerified }: { open: boolean; onClose: () => void; onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const supabase = supabaseBrowser();
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      const factor = data?.totp[0];
      if (listError || !factor) {
        setError('No verified authenticator on this account. Sign out and sign in again to enrol one.');
        return;
      }
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
      if (verifyError) {
        setError('That code did not match. Wait for a new code and try again.');
        return;
      }
      setCode('');
      onVerified();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Confirm with your authenticator" description="This action needs a fresh authenticator check (valid for 5 minutes).">
      <div className="flex flex-col gap-gutter-md">
        <OtpInput value={code} onChange={setCode} disabled={busy} />
        {error ? (
          <p role="alert" className="font-label text-label-sm text-accent-red">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-gutter-sm">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={verify} loading={busy} disabled={code.length !== 6}>
            Verify and continue
          </Button>
        </div>
      </div>
    </Modal>
  );
}
