'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BATCH_LIMITS, type BatchDetailDto, type BatchStatus } from '@hunchlabs/contracts';
import { Button, CheckboxField, FileDropzone, Input, Modal, Textarea, UploadedFileRow } from '@hunchlabs/ui';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useStepUp } from '@/hooks/use-step-up';
import { useUpload } from '@/hooks/use-upload';
import { formatCutoff, istDateInputValue, istEndOfDayIso } from '@/lib/public-data/format';
import { Notice, useAction } from '../../ui';

type ActionId = 'publish' | 'pause' | 'resume' | 'close-early' | 'extend' | 'cancel' | 'production';

const CANCELLABLE: ReadonlySet<BatchStatus> = new Set(['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SCHEDULED', 'LIVE', 'PAUSED', 'CLOSING', 'COLLECTING', 'FUNDED', 'IN_PRODUCTION']);

/** An early close (24 h notice) moves the close before the published cutoff; it cannot be requested twice. */
export function earlyCloseScheduled(batch: Pick<BatchDetailDto, 'closeAt' | 'terms'>): boolean {
  const closeAt = batch.closeAt ? Date.parse(batch.closeAt) : Number.NaN;
  const cutoffAt = batch.terms?.cutoffAt ? Date.parse(batch.terms.cutoffAt) : Number.NaN;
  return Number.isFinite(closeAt) && Number.isFinite(cutoffAt) && closeAt < cutoffAt;
}

/** Which lifecycle actions the batch offers in its current state (the API re-checks every one). */
export function availableActions(batch: Pick<BatchDetailDto, 'status' | 'thresholdReachedAt' | 'closeAt' | 'terms'>, can: (p: Parameters<ReturnType<typeof useSellerOrg>['can']>[0]) => boolean, isOwner: boolean): ActionId[] {
  const actions: ActionId[] = [];
  if (batch.status === 'APPROVED' && can('batch:publish')) actions.push('publish');
  if (batch.status === 'LIVE' && can('batch:manage')) {
    actions.push('pause');
    if (batch.thresholdReachedAt && !earlyCloseScheduled(batch)) actions.push('close-early');
    actions.push('extend');
  }
  if (batch.status === 'PAUSED' && can('batch:manage')) actions.push('resume');
  if (batch.status === 'FUNDED' && can('batch:manage')) actions.push('production');
  if (CANCELLABLE.has(batch.status) && can('batch:cancel') && isOwner) actions.push('cancel');
  return actions;
}

const LABELS: Record<ActionId, string> = {
  publish: 'Publish',
  pause: 'Pause',
  resume: 'Resume',
  'close-early': 'Close early',
  extend: 'Extend cutoff',
  cancel: 'Cancel batch',
  production: 'Production started',
};

function ActionDialog({ action, batch, onClose, onDone }: { action: ActionId; batch: BatchDetailDto; onClose: () => void; onDone: (message: string) => void }) {
  const { api } = useSellerOrg();
  const run = useAction();
  const stepUp = useStepUp();
  const [idempotencyKey] = useIdempotencyKey();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [newCutoff, setNewCutoff] = useState('');
  const upload = useUpload(api.catalog, 'BATCH_UPDATE');
  const terms = batch.terms ?? batch.draftTerms;
  const approvedTerms = batch.draftTerms ?? batch.terms;

  async function submit() {
    const options = { idempotencyKey };
    const result = await run.run(async () => {
      switch (action) {
        case 'publish':
          if (!approvedTerms) throw new Error('No approved terms to publish.');
          return api.batches.publish(
            batch.id,
            { termsVersionId: approvedTerms.id, ...(approvedTerms.checksumSha256 ? { confirmChecksumSha256: approvedTerms.checksumSha256 } : {}) },
            options,
          );
        case 'pause':
          return api.batches.pause(batch.id, { reason: reason.trim() });
        case 'resume':
          return api.batches.resume(batch.id);
        case 'close-early':
          return api.batches.closeEarly(batch.id, { confirm: true }, options);
        case 'extend': {
          const iso = istEndOfDayIso(newCutoff);
          if (!iso) throw new Error('Choose the new cutoff date.');
          return api.batches.createAmendment(batch.id, { type: 'CUTOFF_EXTENSION', newCutoffAt: iso, reason: reason.trim() }, options);
        }
        case 'cancel':
          return stepUp.guard('cancel this batch', () => api.batches.cancel(batch.id, { reason: reason.trim(), confirm: true }, options));
        case 'production':
          return api.batches.markProductionStarted(batch.id, {
            ...(reason.trim() ? { note: reason.trim() } : {}),
            ...(upload.assetIds.length ? { evidenceAssetIds: upload.assetIds } : {}),
          });
      }
    });
    if (result.ok && result.value !== undefined) {
      const messages: Record<ActionId, string> = {
        publish: 'Published. Buyers can pre-order once the batch opens.',
        pause: 'Paused. New pre-orders are blocked until you resume.',
        resume: 'Resumed.',
        'close-early': 'Pre-orders will close in 24 hours. Buyers have been told.',
        extend: 'Cutoff extension sent. Buyers can choose to continue or get a refund.',
        cancel: 'Batch cancelled. Every paid buyer is being refunded in full.',
        production: 'Marked as in production. Buyers have been told.',
      };
      onDone(messages[action]);
    }
  }

  const reasonMin = action === 'pause' ? 3 : action === 'production' ? 0 : 10;
  const needsReason = action === 'pause' || action === 'extend' || action === 'cancel';
  const needsConfirm = action === 'cancel' || action === 'close-early' || action === 'publish';
  const reasonOk = !needsReason || reason.trim().length >= reasonMin;
  const ready = reasonOk && (!needsConfirm || confirmed) && (action !== 'extend' || Boolean(newCutoff)) && !upload.uploading;

  return (
    <Modal open onClose={onClose} title={LABELS[action]} maxWidthClass="max-w-lg">
      <div className="flex flex-col gap-gutter-md">
        {action === 'publish' && approvedTerms ? (
          <>
            <p className="font-body text-body-md text-muted">
              Publishing freezes terms {approvedTerms.label}. Pre-orders open on the opening date and close at {formatCutoff(approvedTerms.cutoffAt)}.
            </p>
            {approvedTerms.checksumSha256 ? <p className="break-all font-label text-label-sm text-muted">Terms fingerprint: {approvedTerms.checksumSha256.slice(0, 16)}…</p> : null}
            <CheckboxField id="pub-confirm" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} label="I have checked the buyer-facing terms and want to publish this batch." />
          </>
        ) : null}
        {action === 'close-early' ? (
          <>
            <p className="font-body text-body-md text-muted">
              Your goal is met. Pre-orders close {BATCH_LIMITS.earlyCloseNoticeHours} hours after you confirm, and everyone who pre-ordered is told.
            </p>
            <CheckboxField id="close-confirm" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} label="Close pre-orders in 24 hours." />
          </>
        ) : null}
        {action === 'extend' && terms ? (
          <>
            <p className="font-body text-body-md text-muted">
              You can extend once, by up to {BATCH_LIMITS.maxCutoffExtensionDays} days, at least {BATCH_LIMITS.cutoffExtensionMinNoticeHours} hours before the current cutoff ({formatCutoff(terms.cutoffAt)}). Each buyer chooses to continue or get a full refund.
            </p>
            <Input id="ext-date" type="date" label="New cutoff" min={istDateInputValue(terms.cutoffAt)} value={newCutoff} onChange={(e) => setNewCutoff(e.target.value)} hint="Closes at 11:59 pm IST on this day." />
          </>
        ) : null}
        {action === 'cancel' ? (
          <p className="font-body text-body-md text-muted">
            Cancelling stops the batch for good. Every paid buyer gets a full refund to their original payment method, started within 24 hours.
          </p>
        ) : null}
        {action === 'resume' ? <p className="font-body text-body-md text-muted">Buyers can pre-order again straight away.</p> : null}
        {action === 'production' ? (
          <>
            <p className="font-body text-body-md text-muted">Tell buyers production has started. Add a photo of the run if you can.</p>
            <FileDropzone label="Photos (optional)" accept="image/jpeg,image/png,image/webp" multiple disabled={upload.uploading} status={upload.uploading ? 'uploading' : 'idle'} onFiles={(files) => void upload.upload(files.slice(0, 10))} />
            {upload.items.map((item) => (
              <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
            ))}
          </>
        ) : null}
        {needsReason || action === 'production' ? (
          <Textarea
            id="action-reason"
            label={action === 'production' ? 'Note to buyers (optional)' : action === 'pause' ? 'Why are you pausing?' : 'Reason (shown to buyers)'}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint={reasonMin ? `At least ${reasonMin} characters.` : undefined}
          />
        ) : null}
        {action === 'cancel' ? (
          <CheckboxField id="cancel-confirm" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} label="I understand every buyer will be refunded and this can't be undone." />
        ) : null}
        <Notice error={run.error} {...(action === 'production' ? { unavailable: "Marking production as started isn't available yet." } : {})} />
        <div className="flex flex-wrap gap-gutter-sm">
          <Button variant={action === 'cancel' ? 'destructive' : 'primary'} disabled={!ready} loading={run.pending} onClick={() => void submit()}>
            {LABELS[action]}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Back
          </Button>
        </div>
      </div>
      {stepUp.dialog}
    </Modal>
  );
}

/** Lifecycle buttons for the batch status page (Plan 02 §5.4–5.6, §11.3). */
export function LifecycleActions({ batch, onChanged }: { batch: BatchDetailDto; onChanged: () => void }) {
  const { basePath, can, isOwner } = useSellerOrg();
  const { notify } = useNotify();
  const [open, setOpen] = useState<ActionId | null>(null);
  const actions = availableActions(batch, can, isOwner);
  const editable = (batch.status === 'DRAFT' || batch.status === 'CHANGES_REQUESTED') && can('batch:write');

  if (!actions.length && !editable) return null;
  return (
    <div className="flex flex-wrap gap-gutter-sm">
      {editable ? (
        <Link href={`${basePath}/batches/${batch.id}/edit`} className="inline-flex min-h-[40px] items-center rounded-full bg-dark-primary px-gutter-md font-label text-label-lg text-dark-on-primary hover:bg-signal-red">
          {batch.status === 'CHANGES_REQUESTED' ? 'Make changes' : 'Continue setup'}
        </Link>
      ) : null}
      {actions.map((action) => (
        <Button key={action} size="sm" variant={action === 'cancel' ? 'destructive' : action === 'publish' ? 'primary' : 'secondary'} onClick={() => setOpen(action)}>
          {LABELS[action]}
        </Button>
      ))}
      {open ? (
        <ActionDialog
          key={open}
          action={open}
          batch={batch}
          onClose={() => setOpen(null)}
          onDone={(message) => {
            setOpen(null);
            notify(message);
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}
