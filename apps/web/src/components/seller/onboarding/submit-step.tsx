'use client';

import { useState } from 'react';
import type { SellerVerificationDto, VerificationChecklistItem, VerificationChecklistItemCode } from '@hunchlabs/contracts';
import { Badge, Button, CheckboxField, StatusBadge, type BadgeTone } from '@hunchlabs/ui';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { formatIstDateTime } from '@/lib/public-data/format';
import { Notice, useAction } from '../ui';

export const CHECKLIST_LABELS: Record<VerificationChecklistItemCode, string> = {
  PAN_VERIFIED: 'PAN verified',
  GST_OR_ENROLMENT: 'GSTIN or e-commerce enrolment',
  CIN_LLPIN_ACTIVE: 'Company or LLP registration active',
  ADDRESSES_COMPLETE: 'Registered, pickup and return addresses',
  SUPPORT_GRIEVANCE_CONTACTS: 'Support and grievance contacts',
  CATEGORY_LICENCES: 'Category licences',
  PAYOUT_ACCOUNT_VERIFIED: 'Payout account verified',
  AGREEMENTS_ACCEPTED: 'Agreements accepted',
  SANCTIONS_SCREENING: 'Screening checks',
};

const ITEM_TONE: Record<VerificationChecklistItem['status'], { tone: BadgeTone; label: string }> = {
  NOT_STARTED: { tone: 'neutral', label: 'To do' },
  PENDING: { tone: 'warning', label: 'Checking' },
  PASSED: { tone: 'success', label: 'Done' },
  FAILED: { tone: 'error', label: 'Fix needed' },
  NOT_APPLICABLE: { tone: 'neutral', label: 'Not needed' },
  WARNING: { tone: 'warning', label: 'Check' },
};

/** Items the seller must finish before submitting (screening is ours, so it never blocks). */
export function blockingItems(verification: SellerVerificationDto): VerificationChecklistItem[] {
  return verification.checklist.filter(
    (item) => item.code !== 'SANCTIONS_SCREENING' && (item.status === 'NOT_STARTED' || item.status === 'FAILED'),
  );
}

export function Checklist({ items }: { items: readonly VerificationChecklistItem[] }) {
  return (
    <ul className="flex flex-col divide-y divide-slate rounded-sm border border-slate">
      {items.map((item) => {
        const tone = ITEM_TONE[item.status];
        return (
          <li key={item.code} className="flex flex-col gap-gutter-xs px-gutter-md py-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-lg text-cloud">{CHECKLIST_LABELS[item.code]}</span>
              <Badge tone={tone.tone}>{tone.label}</Badge>
            </div>
            {item.note ? <p className="font-body text-body-md text-muted">{item.note}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Step 6: checklist, accuracy confirmation (unticked) and submit (OWNER). */
export function SubmitStep({ verification, onSubmitted }: { verification: SellerVerificationDto; onSubmitted: (next: SellerVerificationDto) => void }) {
  const { api, isOwner } = useSellerOrg();
  const { notify } = useNotify();
  const submit = useAction();
  const [confirmed, setConfirmed] = useState(false);
  const blockers = blockingItems(verification);
  const status = verification.verificationStatus;
  const canSubmit = status === 'NOT_STARTED' || status === 'CHANGES_REQUESTED';

  async function onSubmit() {
    const result = await submit.run(() => api.sellers.submitProfile({ confirmAccuracy: true }));
    if (result.ok) {
      notify('Submitted for verification.');
      onSubmitted(result.value);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <StatusBadge kind="seller" status={status} />
        {verification.submittedAt ? <span className="font-label text-label-sm text-muted">Submitted {formatIstDateTime(verification.submittedAt)}</span> : null}
        {verification.slaDueAt ? <span className="font-label text-label-sm text-muted">Review due by {formatIstDateTime(verification.slaDueAt)}</span> : null}
      </div>
      {verification.sellerVisibleNotes ? <Notice tone="warning">{verification.sellerVisibleNotes}</Notice> : null}
      <Checklist items={verification.checklist} />
      {canSubmit ? (
        isOwner ? (
          <div className="flex flex-col gap-gutter-md">
            {blockers.length ? (
              <Notice tone="info">Finish these first: {blockers.map((item) => CHECKLIST_LABELS[item.code]).join(', ')}.</Notice>
            ) : null}
            <CheckboxField
              id="kyb-confirm-accuracy"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              label="I confirm the information I have given is accurate and complete, and I will keep it up to date."
            />
            <Notice error={submit.error} />
            <div>
              <Button disabled={!confirmed || blockers.length > 0} loading={submit.pending} onClick={() => void onSubmit()}>
                Submit for verification
              </Button>
            </div>
          </div>
        ) : (
          <Notice tone="info">The workspace owner submits the business for verification.</Notice>
        )
      ) : null}
    </div>
  );
}
