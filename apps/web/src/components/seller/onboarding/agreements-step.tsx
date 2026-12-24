'use client';

import { useState } from 'react';
import type { SellerAgreementCode, SellerAgreementStatusDto } from '@hunchlabs/contracts';
import { Badge, Button, CheckboxField } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { formatIstDateTime } from '@/lib/public-data/format';
import { Notice, QueryState, useAction } from '../ui';

/** Plain-language summaries (Plan 02 §3.1 step 6). The binding text is the versioned document. */
export const AGREEMENT_SUMMARIES: Record<SellerAgreementCode, { title: string; summary: string }> = {
  SELLER_AGREEMENT: {
    title: 'Seller agreement',
    summary:
      'How batches, fees, payouts and refunds work between you and HunchLabs. Buyer payments are held by our RBI-regulated payment partner and released to you in the stages set in each batch’s terms. Commission and GST on it are deducted from payouts, and refunds or lost chargebacks can be recovered from a holdback or future payouts.',
  },
  SELLER_UNDERTAKING_RULE_6: {
    title: 'Seller undertaking (Consumer Protection E-Commerce Rules, Rule 6)',
    summary:
      'You confirm that your business details, product descriptions, images, prices and claims are accurate, and that what you ship matches what buyers pre-ordered.',
  },
  PA_LINKED_ACCOUNT_TERMS: {
    title: 'Payment partner linked-account terms',
    summary: 'Our payment partner opens a linked account for your business to receive payouts. You agree to its verification and settlement terms.',
  },
};

function AgreementRow({ status, canAccept, onAccepted }: { status: SellerAgreementStatusDto; canAccept: boolean; onAccepted: () => void }) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const accept = useAction();
  const [checked, setChecked] = useState(false);
  const meta = AGREEMENT_SUMMARIES[status.code];

  async function onAccept() {
    const result = await accept.run(() => api.sellers.acceptAgreement(status.code, { documentVersion: status.currentVersion, accepted: true }));
    if (result.ok) {
      notify(`${meta.title} accepted.`);
      onAccepted();
    }
  }

  return (
    <li className="flex flex-col gap-gutter-sm rounded-sm border border-slate bg-obsidian p-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h4 className="font-title text-title-md text-cloud">{meta.title}</h4>
        <span className="flex items-center gap-gutter-sm">
          <span className="font-label text-label-sm text-muted">Version {status.currentVersion}</span>
          {status.acceptance ? <Badge tone="success">Accepted</Badge> : <Badge tone="warning">Not accepted</Badge>}
        </span>
      </div>
      <p className="font-body text-body-md text-muted">{meta.summary}</p>
      {status.acceptance ? (
        <p className="font-label text-label-sm text-muted">Accepted on {formatIstDateTime(status.acceptance.acceptedAt)}</p>
      ) : canAccept ? (
        <div className="flex flex-col gap-gutter-sm">
          <CheckboxField
            id={`agreement-${status.code}`}
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
            label={`I have read the ${meta.title.toLowerCase()} (version ${status.currentVersion}) and accept it for my business.`}
          />
          <Notice error={accept.error} />
          <div>
            <Button size="sm" disabled={!checked} loading={accept.pending} onClick={() => void onAccept()}>
              Accept
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Step 5: agreements (OWNER/ADMIN accept; acceptances are append-only and versioned). */
export function AgreementsStep() {
  const { api, can, orgSlug } = useSellerOrg();
  const agreements = useApiQuery<SellerAgreementStatusDto[]>(`agreements:${orgSlug}`, (signal) => api.sellers.agreements({ signal }));
  const canAccept = can('workspace:manage');
  return (
    <div className="flex flex-col gap-gutter-md">
      {!canAccept ? <Notice tone="info">An owner or admin accepts these agreements for the business.</Notice> : null}
      <QueryState query={agreements} loadingLabel="Loading agreements">
        {(rows) => (
          <ul className="flex flex-col gap-gutter-md">
            {rows.map((status) => (
              <AgreementRow key={status.code} status={status} canAccept={canAccept} onAccepted={agreements.reload} />
            ))}
          </ul>
        )}
      </QueryState>
    </div>
  );
}
