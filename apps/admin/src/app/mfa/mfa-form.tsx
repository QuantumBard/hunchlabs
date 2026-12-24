'use client';

import { Button, OtpInput, StatePanel } from '@hunchlabs/ui';
import { useEffect, useState } from 'react';

import { supabaseBrowser } from '@/lib/supabase/client';

interface Enrolment {
  factorId: string;
  qr: string;
  secret: string;
}

function qrSource(qr: string): string {
  return qr.startsWith('data:') ? qr : `data:image/svg+xml;utf-8,${encodeURIComponent(qr)}`;
}

/** Enrols a TOTP factor (removing stale unverified ones first) or challenges the existing one. */
export function MfaForm({ mode, next }: { mode: 'enrol' | 'challenge'; next: string }) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function prepare() {
      const supabase = supabaseBrowser();
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) throw listError;
      const verified = data.totp[0];
      if (verified) {
        if (!cancelled) setFactorId(verified.id);
        return;
      }
      for (const stale of data.all.filter((factor) => factor.factor_type === 'totp' && factor.status === 'unverified')) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id });
      }
      const { data: enrolled, error: enrolError } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `HunchLabs admin ${new Date().toISOString().slice(0, 10)}` });
      if (enrolError) throw enrolError;
      if (!cancelled) {
        setFactorId(enrolled.id);
        setEnrolment({ factorId: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret });
      }
    }
    prepare().catch((caught: Error) => !cancelled && setError(`Could not start the authenticator step: ${caught.message}`));
    return () => {
      cancelled = true;
    };
  }, [mode]);

  async function verify() {
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId, code });
    if (verifyError) {
      setBusy(false);
      setError('That code did not match. Wait for the next code and try again.');
      return;
    }
    await fetch('/auth/activity', { method: 'POST', credentials: 'same-origin' });
    window.location.assign(next);
  }

  if (error && !factorId) return <StatePanel kind="error" title="Authenticator unavailable" description={error} />;
  return (
    <div className="flex flex-col gap-gutter-md">
      {enrolment ? (
        <div className="flex flex-col items-center gap-gutter-sm">
          <img src={qrSource(enrolment.qr)} alt="QR code for your authenticator app" width={192} height={192} className="rounded-md bg-cloud p-gutter-xs" />
          <p className="text-center font-label text-label-sm text-muted">
            Can&apos;t scan? Enter this key: <code className="break-all text-cloud">{enrolment.secret}</code>
          </p>
        </div>
      ) : null}
      <OtpInput value={code} onChange={setCode} disabled={busy || !factorId} />
      {error ? (
        <p role="alert" className="font-label text-label-sm text-accent-red">
          {error}
        </p>
      ) : null}
      <Button onClick={verify} loading={busy} disabled={!factorId || code.length !== 6}>
        {mode === 'enrol' ? 'Finish setup' : 'Verify'}
      </Button>
    </div>
  );
}
