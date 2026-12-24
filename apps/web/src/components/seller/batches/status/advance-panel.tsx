'use client';

import { useState } from 'react';
import { createAdvanceRequestSchema, submitSpendProofSchema, type AdvanceAvailabilityDto, type AdvanceRequestDto, type BatchDetailDto } from '@hunchlabs/contracts';
import { Button, FileDropzone, Input, Modal, Money, UploadedFileRow, formatBpsPercent, formatInr, humaniseEnum, parseInrToMinor } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useStepUp } from '@/hooks/use-step-up';
import { useUpload } from '@/hooks/use-upload';
import { apiFieldErrors } from '@/lib/api/errors';
import { formatIstDate, istStartOfDayIso } from '@/lib/public-data/format';
import { issuesToErrors } from '../../fields';
import { previewAdvance, type AdvancePreview } from '../../model/advance';
import { DataTable, Notice, QueryState, Section, useAction } from '../../ui';

const PDF_OR_IMAGE = 'application/pdf,image/jpeg,image/png,image/webp';

/** One line under the amounts: what the request releases, and why it can be less than asked. */
function previewText(preview: AdvancePreview, requestedMinor: number): string {
  if (preview.releaseMinor === 0) {
    return preview.smallestShareMinor === null
      ? 'Nothing can be released yet.'
      : `Nothing would be released: an advance is paid in whole pre-order shares, and the smallest is ${formatInr(preview.smallestShareMinor)}.`;
  }
  if (preview.releaseMinor === requestedMinor) return `This request releases ${formatInr(preview.releaseMinor)}.`;
  const best = preview.bestMinor > preview.releaseMinor ? ` Ask for ${formatInr(preview.bestMinor)} to release the most you can now.` : '';
  return `This request releases ${formatInr(preview.releaseMinor)}: an advance is paid in whole pre-order shares, so it cannot be exactly ${formatInr(requestedMinor)}.${best}`;
}

function AdvanceRequestForm({ batch, availability, onDone }: { batch: BatchDetailDto; availability: AdvanceAvailabilityDto | undefined; onDone: () => void }) {
  const { api } = useSellerOrg();
  const stepUp = useStepUp();
  const [idempotencyKey] = useIdempotencyKey();
  const submit = useAction();
  // No dedicated PO purpose exists yet; KYB_DOC keeps the PO private to the org and reviewers.
  const upload = useUpload(api.catalog, 'KYB_DOC');
  const [supplierName, setSupplierName] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [poAmount, setPoAmount] = useState('');
  const [requested, setRequested] = useState('');
  const [supplyDate, setSupplyDate] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const requestedMinor = parseInrToMinor(requested);
  const poMinor = parseInrToMinor(poAmount);
  const preview = availability && requestedMinor !== null && requestedMinor > 0 && poMinor !== null && poMinor > 0 ? previewAdvance(availability, requestedMinor, poMinor) : null;

  async function onSubmit() {
    const parsed = createAdvanceRequestSchema.safeParse({
      supplierName: supplierName.trim(),
      supplierGstin: supplierGstin.trim().toUpperCase(),
      poAmountMinor: parseInrToMinor(poAmount) ?? 0,
      requestedAmountMinor: parseInrToMinor(requested) ?? 0,
      poAssetIds: upload.assetIds,
      expectedSupplyDate: supplyDate ? (istStartOfDayIso(supplyDate) ?? '') : '',
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    if (availability && parsed.data.requestedAmountMinor > availability.availableMinor) {
      setErrors({ requestedAmountMinor: `This is more than the ${formatInr(availability.availableMinor)} you can draw now.` });
      return;
    }
    if (preview && preview.releaseMinor === 0 && preview.smallestShareMinor !== null) {
      setErrors({ requestedAmountMinor: `Ask for at least ${formatInr(preview.smallestShareMinor)}: an advance is paid in whole pre-order shares.` });
      return;
    }
    setErrors({});
    const result = await submit.run(() => stepUp.guard('request an advance', () => api.finance.requestAdvance(batch.id, parsed.data, { idempotencyKey })));
    if (result.ok && result.value) onDone();
    else if (!result.ok) setErrors(apiFieldErrors(result.error));
  }

  return (
    <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
      <Input id="adv-supplier" label="Supplier name" required value={supplierName} onChange={(e) => setSupplierName(e.target.value)} error={errors.supplierName} />
      <Input id="adv-gstin" label="Supplier GSTIN" required maxLength={15} value={supplierGstin} onChange={(e) => setSupplierGstin(e.target.value.toUpperCase())} error={errors.supplierGstin} />
      <Input id="adv-po" label="Purchase order amount (₹)" required inputMode="decimal" value={poAmount} onChange={(e) => setPoAmount(e.target.value)} error={errors.poAmountMinor} />
      <Input id="adv-requested" label="Advance requested (₹)" required inputMode="decimal" value={requested} onChange={(e) => setRequested(e.target.value)} error={errors.requestedAmountMinor} hint={availability ? `Up to ${formatInr(availability.availableMinor)} now, and never more than the PO.` : 'Never more than the PO.'} />
      <Input id="adv-date" type="date" label="Expected supply date" required value={supplyDate} onChange={(e) => setSupplyDate(e.target.value)} error={errors.expectedSupplyDate} />
      <p className="font-body text-body-md text-muted md:col-span-2" aria-live="polite">
        {preview && requestedMinor !== null ? previewText(preview, requestedMinor) : null}
      </p>
      <div className="md:col-span-2">
        <FileDropzone label="Purchase order or proforma (PDF or photo, up to 5)" accept={PDF_OR_IMAGE} multiple disabled={upload.uploading} status={upload.uploading ? 'uploading' : 'idle'} onFiles={(files) => void upload.upload(files.slice(0, 5))} />
        {upload.items.map((item) => (
          <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
        ))}
        {errors.poAssetIds ? <p className="font-label text-label-sm text-accent-red">{errors.poAssetIds}</p> : null}
      </div>
      <Notice error={submit.error} className="md:col-span-2" />
      <div className="md:col-span-2">
        <Button loading={submit.pending} disabled={upload.uploading} onClick={() => void onSubmit()}>
          Request advance
        </Button>
      </div>
      {stepUp.dialog}
    </div>
  );
}

function SpendProofDialog({ request, onClose, onDone }: { request: AdvanceRequestDto; onClose: () => void; onDone: () => void }) {
  const { api } = useSellerOrg();
  const submit = useAction();
  const upload = useUpload(api.catalog, 'KYB_DOC');
  const [paid, setPaid] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [reference, setReference] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit() {
    const parsed = submitSpendProofSchema.safeParse({
      receiptAssetIds: upload.assetIds,
      paidAmountMinor: parseInrToMinor(paid) ?? 0,
      paidAt: paidOn ? (istStartOfDayIso(paidOn) ?? '') : '',
      ...(reference.trim() ? { bankReference: reference.trim() } : {}),
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    const result = await submit.run(() => api.finance.submitSpendProof(request.id, parsed.data));
    if (result.ok) onDone();
    else setErrors(apiFieldErrors(result.error));
  }

  return (
    <Modal open onClose={onClose} title="Proof of payment to supplier" maxWidthClass="max-w-lg">
      <div className="flex flex-col gap-gutter-md">
        <p className="font-body text-body-md text-muted">Upload the supplier&apos;s receipt for the advance{request.spendProofDueAt ? ` by ${formatIstDate(request.spendProofDueAt)}` : ''}.</p>
        <Input id="sp-amount" label="Amount paid (₹)" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} error={errors.paidAmountMinor} />
        <Input id="sp-date" type="date" label="Paid on" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} error={errors.paidAt} />
        <Input id="sp-ref" label="Bank reference (optional)" value={reference} onChange={(e) => setReference(e.target.value)} error={errors.bankReference} />
        <FileDropzone label="Receipts (up to 5)" accept={PDF_OR_IMAGE} multiple disabled={upload.uploading} status={upload.uploading ? 'uploading' : 'idle'} onFiles={(files) => void upload.upload(files.slice(0, 5))} />
        {upload.items.map((item) => (
          <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
        ))}
        {errors.receiptAssetIds ? <p className="font-label text-label-sm text-accent-red">{errors.receiptAssetIds}</p> : null}
        <Notice error={submit.error} />
        <div className="flex gap-gutter-sm">
          <Button loading={submit.pending} disabled={upload.uploading} onClick={() => void onSubmit()}>
            Submit proof
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Back
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** The amount a request releases (whole shares; fixed at approval). A rejected request releases nothing. */
function releaseCell(request: AdvanceRequestDto) {
  if (request.status === 'REJECTED') return '—';
  const amount = request.releaseAmountMinor ?? request.approvedAmountMinor;
  return amount === null || amount === undefined ? '—' : <Money key="rl" minor={amount} />;
}

/** Tranche A (Plan 02 §6.4): an advance at goal-met, only against a verified supplier PO. */
export function AdvancePanel({ batch }: { batch: BatchDetailDto }) {
  const { api, can, isOwner, orgSlug } = useSellerOrg();
  const { notify } = useNotify();
  const policy = batch.terms?.releasePolicy;
  const relevant = Boolean(policy && policy.advanceBps > 0) && ['FUNDED', 'IN_PRODUCTION', 'DISPATCHING', 'DISPATCHED', 'DELIVERED', 'SETTLED'].includes(batch.status);
  const requests = useApiQuery<AdvanceRequestDto[]>(relevant && can('finance:read') ? `advance-requests:${orgSlug}:${batch.id}` : null, (signal) => api.finance.advanceRequests(batch.id, { signal }));
  const availability = useApiQuery<AdvanceAvailabilityDto>(
    relevant && batch.status === 'FUNDED' && can('finance:read') ? `advance-availability:${orgSlug}:${batch.id}` : null,
    (signal) => api.finance.advanceAvailability(batch.id, { signal }),
  );
  const [proofFor, setProofFor] = useState<AdvanceRequestDto | null>(null);

  if (!relevant || !policy || !can('finance:read')) return null;
  const available = availability.data;
  const shareCount = available?.shareAmountsMinor.length ?? 0;
  const hasActiveRequest = (requests.data ?? []).some((request) => request.status !== 'REJECTED');

  return (
    <Section
      title="Advance for production"
      description={
        <>
          Your terms let you draw up to {formatBpsPercent(policy.advanceBps)} of each pre-order payment to pay your supplier, against a verified purchase order.
          {available && shareCount > 0 ? (
            <>
              {' '}Right now that is up to <Money minor={available.availableMinor} /> from {shareCount} {shareCount === 1 ? 'pre-order' : 'pre-orders'}.
            </>
          ) : null}{' '}
          The rest is paid when you ship and after delivery.
        </>
      }
    >
      <QueryState query={requests} loadingLabel="Loading advance requests">
        {(rows) => (
          <DataTable
            caption="Advance requests"
            columns={['Supplier', 'PO', 'Requested', 'To release', 'Status', '']}
            empty="No advance requested yet."
            rows={rows.map((request) => ({
              key: request.id,
              cells: [
                request.supplierName,
                <Money key="po" minor={request.poAmountMinor} />,
                <Money key="rq" minor={request.requestedAmountMinor} />,
                releaseCell(request),
                humaniseEnum(request.status),
                request.status === 'SPEND_PROOF_DUE' || request.status === 'SPEND_PROOF_OVERDUE' ? (
                  <Button key="p" size="sm" variant="secondary" onClick={() => setProofFor(request)}>
                    Add proof
                  </Button>
                ) : null,
              ],
            }))}
          />
        )}
      </QueryState>
      {batch.status === 'FUNDED' && !hasActiveRequest ? (
        isOwner ? (
          <AdvanceRequestForm
            batch={batch}
            availability={available}
            onDone={() => {
              notify('Advance requested. We verify the purchase order before releasing it.');
              requests.reload();
              availability.reload();
            }}
          />
        ) : (
          <Notice tone="info">The workspace owner requests advances.</Notice>
        )
      ) : null}
      {proofFor ? (
        <SpendProofDialog
          request={proofFor}
          onClose={() => setProofFor(null)}
          onDone={() => {
            setProofFor(null);
            notify('Proof submitted.');
            requests.reload();
          }}
        />
      ) : null}
    </Section>
  );
}
