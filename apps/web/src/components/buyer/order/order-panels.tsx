'use client';

import { useState } from 'react';
import type { BuyerPreorderDto, CancelPreorderInput, PreorderDocumentsDto } from '@hunchlabs/contracts';
import { Button, Card, CheckboxField, Modal, Money, Select, StatusBadge, Textarea, humaniseEnum, statusMeta } from '@hunchlabs/ui';
import { Notice, QueryState, useAction } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { useNotify } from '@/hooks/use-notify';
import { getBrowserApi } from '@/lib/api/browser';
import { formatIstDate, formatIstDateTime } from '@/lib/public-data/format';

const CANCEL_REASONS: ReadonlyArray<{ value: CancelPreorderInput['reason']; label: string }> = [
  { value: 'CHANGED_MIND', label: 'I changed my mind' },
  { value: 'ORDERED_BY_MISTAKE', label: 'I ordered by mistake' },
  { value: 'FOUND_ELSEWHERE', label: 'I found it elsewhere' },
  { value: 'DELIVERY_TOO_LATE', label: 'Delivery is too late for me' },
  { value: 'OTHER', label: 'Something else' },
];

export function Timeline({ order }: { order: BuyerPreorderDto }) {
  const entries = [...order.timeline].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return (
    <ol className="flex flex-col gap-gutter-sm">
      {entries.map((entry, index) => (
        <li key={`${entry.status}-${entry.at}-${index}`} className="flex gap-gutter-sm">
          <span aria-hidden="true" className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${index === entries.length - 1 ? 'bg-accent-red' : 'bg-slate'}`} />
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-lg text-cloud">{statusMeta('preorder', entry.status).label}</span>
            {entry.message ? <span className="font-body text-body-md text-muted">{entry.message}</span> : null}
            <span className="font-label text-label-sm text-muted">{formatIstDateTime(entry.at)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CancelPanel({ order, onChanged }: { order: BuyerPreorderDto; onChanged: (next: BuyerPreorderDto) => void }) {
  const { notify } = useNotify();
  const action = useAction();
  const [idempotencyKey] = useIdempotencyKey();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CancelPreorderInput['reason'] | ''>('');
  const [note, setNote] = useState('');
  if (!order.canCancel) return null;

  async function onCancel() {
    if (!reason) return;
    const result = await action.run(() => getBrowserApi().buyer.cancelPreorder(order.id, { reason, ...(note.trim() ? { note: note.trim() } : {}) }, { idempotencyKey }));
    if (result.ok) {
      setOpen(false);
      notify('Pre-order cancelled. Your full refund starts within 24 hours.');
      onChanged(result.value);
    }
  }

  return (
    <>
      <div>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Cancel pre-order
        </Button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Cancel this pre-order?" maxWidthClass="max-w-md">
        <div className="flex flex-col gap-gutter-md">
          <p className="font-body text-body-md text-muted">
            You get a full refund of <Money minor={order.paidMinor} /> to your original payment method, with no fee. We start it within 24 hours, and your bank usually credits it within 5–7 working days.
          </p>
          <Select id="cancel-reason" label="Why are you cancelling?" required value={reason} onChange={(e) => setReason(e.target.value as CancelPreorderInput['reason'])}>
            <option value="">Choose…</option>
            {CANCEL_REASONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Textarea id="cancel-note" label="Anything else? (optional)" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <Notice error={action.error} />
          <div className="flex gap-gutter-sm">
            <Button variant="destructive" disabled={!reason} loading={action.pending} onClick={() => void onCancel()}>
              Cancel and refund me
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Keep my pre-order
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export function AmendmentPanel({ order, onChanged }: { order: BuyerPreorderDto; onChanged: (next: BuyerPreorderDto) => void }) {
  const { notify } = useNotify();
  const action = useAction();
  const pending = order.pendingAmendment;
  if (!pending) return null;

  async function respond(outcome: 'CONTINUE' | 'REFUND') {
    if (!pending) return;
    const result = await action.run(() => getBrowserApi().buyer.respondToAmendment(order.id, { amendmentId: pending.amendmentId, outcome }));
    if (result.ok) {
      notify(outcome === 'REFUND' ? 'Your full refund starts within 24 hours.' : 'Thanks. Your pre-order stays in the batch.');
      onChanged(result.value);
    }
  }

  const what = pending.type === 'DISPATCH_DELAY' ? 'a later dispatch date' : pending.type === 'CUTOFF_EXTENSION' ? 'more time to reach the batch goal' : 'a change to this batch';
  return (
    <Card redEdge className="flex flex-col gap-gutter-sm" role="region" aria-label="Your answer is needed">
      <h2 className="font-title text-title-md text-cloud">Your answer is needed</h2>
      <p className="font-body text-body-md text-muted">
        {order.batch.sellerDisplayName} has asked for {what}. You can keep your pre-order, or cancel it for a full refund. If you don&apos;t answer by {formatIstDateTime(pending.dueAt)},{' '}
        {pending.defaultOutcome === 'REFUND' ? 'we refund you in full.' : 'your pre-order stays in the batch.'}
      </p>
      <Notice error={action.error} />
      <div className="flex flex-wrap gap-gutter-sm">
        <Button loading={action.pending} onClick={() => void respond('CONTINUE')}>
          Keep my pre-order
        </Button>
        <Button variant="secondary" loading={action.pending} onClick={() => void respond('REFUND')}>
          Refund me in full
        </Button>
      </div>
    </Card>
  );
}

export function DeliveryPanel({ order, onChanged, onProblem }: { order: BuyerPreorderDto; onChanged: (next: BuyerPreorderDto) => void; onProblem: () => void }) {
  const { notify } = useNotify();
  const action = useAction();
  const [goodCondition, setGoodCondition] = useState(false);
  const shipment = order.shipment;
  if (!shipment) return null;
  const canConfirm = order.status !== 'DELIVERED' && (shipment.status === 'DELIVERED' || shipment.status === 'OUT_FOR_DELIVERY' || shipment.status === 'IN_TRANSIT');

  async function confirm() {
    const result = await action.run(() => getBrowserApi().buyer.confirmDelivery(order.id, { receivedInGoodCondition: goodCondition }));
    if (result.ok) {
      notify(goodCondition ? 'Thanks for confirming.' : 'Thanks. Tell us what went wrong so we can help.');
      onChanged(result.value);
      if (!goodCondition) onProblem();
    }
  }

  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <StatusBadge kind="shipment" status={shipment.status} />
        <span className="font-body text-body-md text-cloud">
          {shipment.carrier}
          {shipment.awb ? ` · ${shipment.awb}` : ''}
        </span>
        {shipment.trackingUrl ? (
          <a href={shipment.trackingUrl} target="_blank" rel="noreferrer" className="font-label text-label-sm text-accent-red hover:underline">
            Track
          </a>
        ) : null}
        {shipment.deliveredAt ? <span className="font-label text-label-sm text-muted">Delivered {formatIstDateTime(shipment.deliveredAt)}</span> : null}
      </div>
      {canConfirm ? (
        <div className="flex flex-col gap-gutter-sm rounded-sm border border-slate p-gutter-md">
          <span className="font-label text-label-lg text-cloud">Got your order?</span>
          <CheckboxField id="delivery-good" checked={goodCondition} onChange={(e) => setGoodCondition(e.target.checked)} label="It arrived and is in good condition." />
          <Notice error={action.error} />
          <div className="flex flex-wrap gap-gutter-sm">
            <Button size="sm" loading={action.pending} onClick={() => void confirm()}>
              Confirm delivery
            </Button>
            <Button size="sm" variant="ghost" onClick={onProblem}>
              Report a problem
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function RefundsPanel({ order }: { order: BuyerPreorderDto }) {
  if (order.refunds.length === 0) return null;
  return (
    <ul className="flex flex-col gap-gutter-sm">
      {order.refunds.map((refund) => (
        <li key={refund.id} className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-sm border border-slate p-gutter-sm">
          <span className="flex items-center gap-gutter-sm">
            <Money minor={refund.amountMinor} className="font-label text-label-lg text-cloud" />
            <StatusBadge kind="refund" status={refund.status} />
          </span>
          <span className="font-label text-label-sm text-muted">
            {refund.processedAt ? `Processed ${formatIstDate(refund.processedAt)}` : 'Your bank usually credits it within 5–7 working days of processing.'}
            {refund.arn ? ` · Bank reference ${refund.arn}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function DocumentsPanel({ orderId }: { orderId: string }) {
  const documents = useApiQuery<PreorderDocumentsDto>(`preorder-docs:${orderId}`, (signal) => getBrowserApi().buyer.documents(orderId, { signal }));
  return (
    <QueryState query={documents} loadingLabel="Loading documents">
      {(data) =>
        data.documents.length === 0 ? (
          <p className="font-body text-body-md text-muted">Your receipt and invoice appear here once they are issued.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-xs">
            {data.documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-gutter-sm font-body text-body-md">
                <span className="text-cloud">
                  {humaniseEnum(doc.kind)} {doc.number}
                </span>
                <span className="flex items-center gap-gutter-sm font-label text-label-sm text-muted">
                  {formatIstDate(doc.issuedAt)}
                  {doc.downloadUrl ? (
                    <a href={doc.downloadUrl} target="_blank" rel="noreferrer" className="text-accent-red hover:underline">
                      Download
                    </a>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )
      }
    </QueryState>
  );
}
