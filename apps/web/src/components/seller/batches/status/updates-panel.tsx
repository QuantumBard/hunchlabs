'use client';

import { useState } from 'react';
import { BATCH_LIMITS, createBatchUpdateSchema, type BatchAmendmentDto, type BatchDetailDto, type BatchUpdateDto } from '@hunchlabs/contracts';
import { Button, FileDropzone, Input, Modal, Textarea, UploadedFileRow, humaniseEnum } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useUpload } from '@/hooks/use-upload';
import { apiFieldErrors, isNotAvailableYet } from '@/lib/api/errors';
import { formatIstDate, formatIstDateTime, istDateInputValue, istEndOfDayIso } from '@/lib/public-data/format';
import { issuesToErrors } from '../../fields';
import { DataTable, Notice, QueryState, Section, useAction } from '../../ui';

const UPDATE_STATUSES = new Set(['LIVE', 'PAUSED', 'CLOSING', 'COLLECTING', 'FUNDED', 'IN_PRODUCTION', 'DISPATCHING', 'DISPATCHED']);
const DELAY_STATUSES = new Set(['FUNDED', 'IN_PRODUCTION', 'DISPATCHING']);

function PostUpdateForm({ batchId, onPosted }: { batchId: string; onPosted: () => void }) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const post = useAction();
  const upload = useUpload(api.catalog, 'BATCH_UPDATE');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit() {
    const parsed = createBatchUpdateSchema.safeParse({ title: title.trim(), body: body.trim(), assetIds: upload.assetIds });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await post.run(() => api.batches.postUpdate(batchId, parsed.data));
    if (result.ok) {
      notify('Update posted. Buyers can see it on the batch page.');
      setTitle('');
      setBody('');
      upload.reset();
      onPosted();
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <div className="flex flex-col gap-gutter-sm rounded-sm border border-slate p-gutter-md">
      <h3 className="font-title text-title-md text-cloud">Post an update</h3>
      <Input id="upd-title" label="Title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} />
      <Textarea id="upd-body" label="What's happening" rows={4} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} error={errors.body} hint="Shown publicly on the batch page and sent to buyers." />
      <FileDropzone label="Photos (optional, up to 8)" accept="image/jpeg,image/png,image/webp" multiple disabled={upload.uploading || upload.items.length >= 8} status={upload.uploading ? 'uploading' : 'idle'} onFiles={(files) => void upload.upload(files.slice(0, 8 - upload.items.length))} />
      {upload.items.map((item) => (
        <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
      ))}
      <Notice error={post.error} unavailable="Posting updates isn't available yet." />
      <div>
        <Button loading={post.pending} disabled={upload.uploading} onClick={() => void onSubmit()}>
          Post update
        </Button>
      </div>
    </div>
  );
}

function DelayDialog({ batch, onClose, onDone }: { batch: BatchDetailDto; onClose: () => void; onDone: () => void }) {
  const { api } = useSellerOrg();
  const run = useAction();
  const [idempotencyKey] = useIdempotencyKey();
  const upload = useUpload(api.catalog, 'BATCH_UPDATE');
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const terms = batch.terms;

  async function submit() {
    const iso = istEndOfDayIso(date);
    if (!iso) return;
    const result = await run.run(() =>
      api.batches.createAmendment(batch.id, { type: 'DISPATCH_DELAY', newEstDispatchBy: iso, reason: reason.trim(), evidenceAssetIds: upload.assetIds }, { idempotencyKey }),
    );
    if (result.ok) onDone();
  }

  return (
    <Modal open onClose={onClose} title="Propose a new dispatch date" maxWidthClass="max-w-lg">
      <div className="flex flex-col gap-gutter-md">
        <p className="font-body text-body-md text-muted">
          Every buyer is asked to continue or take a full refund, and has {BATCH_LIMITS.amendmentResponseWindowDays} days to answer.
          {terms ? ` The current last dispatch date is ${formatIstDate(terms.estDispatchBy)}.` : ''}
        </p>
        <Input id="delay-date" type="date" label="New last dispatch date" min={terms ? istDateInputValue(terms.estDispatchBy) : undefined} value={date} onChange={(e) => setDate(e.target.value)} />
        <Textarea id="delay-reason" label="Reason (shown to buyers)" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} hint="At least 10 characters. Be specific: what happened and what you are doing about it." />
        <FileDropzone label="Evidence (required, e.g. a supplier note)" accept="image/jpeg,image/png,image/webp" multiple disabled={upload.uploading} status={upload.uploading ? 'uploading' : 'idle'} onFiles={(files) => void upload.upload(files.slice(0, 10))} />
        {upload.items.map((item) => (
          <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
        ))}
        <Notice error={run.error} />
        <div className="flex gap-gutter-sm">
          <Button disabled={!date || reason.trim().length < 10 || upload.assetIds.length === 0 || upload.uploading} loading={run.pending} onClick={() => void submit()}>
            Send to buyers
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Back
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function describeAmendment(amendment: BatchAmendmentDto): string {
  const to = amendment.toValue as Record<string, unknown>;
  const value = (to.newCutoffAt ?? to.newEstDispatchBy ?? to.closeAt) as string | undefined;
  return value ? `${humaniseEnum(amendment.type)} to ${formatIstDate(value)}` : humaniseEnum(amendment.type);
}

/** Production updates and amendments (Plan 02 §5.6, §11.3). */
export function UpdatesPanel({ batch, onChanged }: { batch: BatchDetailDto; onChanged: () => void }) {
  const { api, can, orgSlug } = useSellerOrg();
  const { notify } = useNotify();
  const updates = useApiQuery<BatchUpdateDto[]>(`batch-updates:${orgSlug}:${batch.id}`, (signal) => api.batches.updates(batch.id, { signal }));
  const amendments = useApiQuery<BatchAmendmentDto[]>(`batch-amendments:${orgSlug}:${batch.id}`, (signal) => api.batches.amendments(batch.id, { signal }));
  const [delayOpen, setDelayOpen] = useState(false);
  const canManage = can('batch:manage');

  return (
    <Section
      title="Updates and changes"
      description="Keep buyers posted. Changes to dates always give buyers the choice of a full refund."
      actions={
        canManage && DELAY_STATUSES.has(batch.status) ? (
          <Button size="sm" variant="secondary" onClick={() => setDelayOpen(true)}>
            Propose a delay
          </Button>
        ) : null
      }
    >
      <QueryState query={amendments} loadingLabel="Loading changes">
        {(rows) =>
          rows.length ? (
            <DataTable
              caption="Changes to terms"
              columns={['Change', 'Reason', 'Buyers answer by', 'If no answer', 'Sent']}
              rows={rows.map((amendment) => ({
                key: amendment.id,
                cells: [
                  describeAmendment(amendment),
                  amendment.reason,
                  amendment.buyerResponseDueAt ? formatIstDateTime(amendment.buyerResponseDueAt) : '—',
                  amendment.defaultOutcome === 'REFUND' ? 'Refund' : amendment.defaultOutcome === 'CONTINUE' ? 'Continue' : '—',
                  formatIstDate(amendment.createdAt),
                ],
              }))}
            />
          ) : null
        }
      </QueryState>
      <QueryState query={updates} loadingLabel="Loading updates" unavailable="Production updates aren't available yet.">
        {(rows) => (
          <ul className="flex flex-col gap-gutter-sm">
            {rows.length === 0 ? <li className="font-body text-body-md text-muted">No updates posted yet.</li> : null}
            {rows.map((update) => (
              <li key={update.id} className="flex flex-col gap-gutter-xs rounded-sm border border-slate bg-obsidian p-gutter-md">
                <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                  <h3 className="font-title text-title-md text-cloud">{update.title}</h3>
                  <span className="font-label text-label-sm text-muted">{formatIstDateTime(update.postedAt)}</span>
                </div>
                <p className="whitespace-pre-line font-body text-body-md text-muted">{update.body}</p>
                {update.imageUrls.length ? (
                  <div className="flex flex-wrap gap-gutter-sm">
                    {update.imageUrls.map((url) => (
                      // Public CDN URLs from the API.
                      <img key={url} src={url} alt="" className="h-20 w-20 rounded-sm object-cover" />
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {canManage && UPDATE_STATUSES.has(batch.status) && !isNotAvailableYet(updates.error) ? <PostUpdateForm batchId={batch.id} onPosted={updates.reload} /> : null}
      {delayOpen ? (
        <DelayDialog
          batch={batch}
          onClose={() => setDelayOpen(false)}
          onDone={() => {
            setDelayOpen(false);
            notify('Delay sent. Each buyer chooses to continue or get a full refund.');
            amendments.reload();
            onChanged();
          }}
        />
      ) : null}
    </Section>
  );
}
