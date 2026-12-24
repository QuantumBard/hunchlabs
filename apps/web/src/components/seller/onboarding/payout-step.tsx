'use client';

import { useState, type FormEvent } from 'react';
import { createPayoutAccountSchema, type PayoutAccountDto } from '@hunchlabs/contracts';
import { Button, Input, StatusBadge } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useStepUp } from '@/hooks/use-step-up';
import { apiFieldErrors } from '@/lib/api/errors';
import { formatIstDateTime } from '@/lib/public-data/format';
import { issuesToErrors } from '../fields';
import { DataTable, Notice, QueryState, useAction } from '../ui';

/**
 * Step 4: payout bank account (Plan 02 §3.1 step 5). Owner only, needs a recent second factor,
 * and is idempotent: the same key is reused when the owner retries after verifying.
 */
export function PayoutStep() {
  const { api, isOwner, orgSlug } = useSellerOrg();
  const { notify } = useNotify();
  const accounts = useApiQuery<PayoutAccountDto[]>(`payout-accounts:${orgSlug}`, (signal) => api.sellers.payoutAccounts({ signal }));
  const stepUp = useStepUp();
  const [idempotencyKey, resetKey] = useIdempotencyKey();
  const save = useAction();
  const [holder, setHolder] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmNumber, setConfirmNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (accountNumber !== confirmNumber) {
      setErrors({ confirmNumber: 'Account numbers do not match' });
      return;
    }
    const parsed = createPayoutAccountSchema.safeParse({ accountHolderName: holder.trim(), accountNumber: accountNumber.trim(), ifsc: ifsc.trim().toUpperCase() });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() => stepUp.guard('add a payout account', () => api.sellers.createPayoutAccount(parsed.data, { idempotencyKey })));
    if (result.ok && result.value) {
      notify('Payout account added. We are verifying it with a ₹1 test deposit.');
      setHolder('');
      setAccountNumber('');
      setConfirmNumber('');
      setIfsc('');
      resetKey();
      accounts.reload();
    } else if (!result.ok) {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <p className="max-w-prose font-body text-body-md text-muted">
        Payouts go only to a verified account in your business&apos;s name. Buyer payments are held by our RBI-regulated payment partner until each
        release condition in your batch terms is met. A newly added or changed account waits 72 hours before it can receive a payout.
      </p>
      <QueryState query={accounts} loadingLabel="Loading payout accounts">
        {(rows) => (
          <DataTable
            caption="Payout accounts"
            columns={['Account holder', 'Account', 'IFSC', 'Status', 'Payouts from']}
            empty="No payout account yet."
            rows={rows.map((account) => ({
              key: account.id,
              cells: [
                account.accountHolderName,
                `•••• ${account.accountLast4}${account.isPrimary ? ' (primary)' : ''}`,
                account.ifsc,
                <StatusBadge key="s" kind="payoutAccount" status={account.status} />,
                account.coolingOffUntil ? formatIstDateTime(account.coolingOffUntil) : 'Now',
              ],
            }))}
          />
        )}
      </QueryState>
      {isOwner ? (
        <form className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" onSubmit={onSubmit} noValidate>
          <div className="md:col-span-2">
            <Input id="payout-holder" label="Account holder name" required value={holder} onChange={(e) => setHolder(e.target.value)} error={errors.accountHolderName} hint="Must match your legal name or trade name." />
          </div>
          <Input
            id="payout-number"
            label="Account number"
            required
            inputMode="numeric"
            autoComplete="off"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
            error={errors.accountNumber}
          />
          <Input
            id="payout-number-confirm"
            label="Re-enter account number"
            required
            inputMode="numeric"
            autoComplete="off"
            value={confirmNumber}
            onChange={(e) => setConfirmNumber(e.target.value.replace(/\D/g, ''))}
            onPaste={(e) => e.preventDefault()}
            error={errors.confirmNumber}
          />
          <Input id="payout-ifsc" label="IFSC" required maxLength={11} value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} error={errors.ifsc} />
          <Notice error={save.error} className="md:col-span-2" />
          <div className="md:col-span-2">
            <Button type="submit" loading={save.pending}>
              Add payout account
            </Button>
          </div>
        </form>
      ) : (
        <Notice tone="info">Only the workspace owner can add or change the payout account.</Notice>
      )}
      {stepUp.dialog}
    </div>
  );
}
