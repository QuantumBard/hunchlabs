'use client';

import { useState } from 'react';
import { releasePolicySchema, type BatchDetailDto, type BatchPreviewDto } from '@hunchlabs/contracts';
import { Button, CheckboxField, Money, StatePanel, Textarea, formatBpsPercent } from '@hunchlabs/ui';
import { batchRuleSentence, buyerReleaseSentence, dispatchSentence, holdSentence, refundSentence, sellerReleaseSentence } from '@/lib/public-data/claims';
import { describeApiError } from '@/lib/api/errors';
import { draftKeyForServerPath, stepForField, type BatchWizardStepId } from '../model/batch-wizard';
import { DataTable, Notice } from '../ui';

const TRANCHE_LABELS = { ADVANCE: 'At goal met', DISPATCH: 'When you ship', HOLDBACK: 'After delivery' } as const;

/** The release policy as the API will freeze it: preview snapshot first, then the draft terms. */
export function previewReleasePolicy(preview: BatchPreviewDto, batch: BatchDetailDto) {
  const fromSnapshot = releasePolicySchema.safeParse((preview.snapshot as { releasePolicy?: unknown }).releasePolicy);
  if (fromSnapshot.success) return fromSnapshot.data;
  return (batch.draftTerms ?? batch.terms)?.releasePolicy ?? null;
}

/**
 * Review (Plan 02 §5.2, §6.6): everything here is rendered from `GET /batches/:id/preview`
 * (tranche wording, net proceeds, blockers), never from static copy.
 */
export function ReviewStep({
  batch,
  preview,
  previewError,
  loading,
  onReload,
  onJump,
  onSubmit,
  submitting,
  submitError,
  canSubmit,
}: {
  batch: BatchDetailDto;
  preview: BatchPreviewDto | undefined;
  previewError: unknown;
  loading: boolean;
  onReload: () => void;
  onJump: (step: BatchWizardStepId) => void;
  onSubmit: (note: string) => void;
  submitting: boolean;
  submitError: unknown;
  canSubmit: boolean;
}) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [note, setNote] = useState('');

  if (loading && !preview) return <StatePanel kind="loading" title="Building your preview" description="" />;
  if (!preview) {
    return <StatePanel kind="error" title="The preview didn't load" description={describeApiError(previewError)} actionLabel="Try again" onAction={onReload} />;
  }

  const terms = batch.draftTerms ?? batch.terms;
  const policy = previewReleasePolicy(preview, batch);
  const net = preview.netProceeds;
  const blockers = preview.submitBlockers;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {blockers.length ? (
        <div className="flex flex-col gap-gutter-sm rounded-sm border border-warning bg-warning/10 p-gutter-md" role="status">
          <h3 className="font-title text-title-md text-cloud">Fix before submitting</h3>
          <ul className="flex flex-col gap-gutter-xs">
            {blockers.map((issue, index) => {
              const step = stepForField(draftKeyForServerPath(issue.path));
              return (
                <li key={`${issue.code}-${index}`} className="flex flex-wrap items-center justify-between gap-gutter-sm font-body text-body-md text-cloud">
                  <span>{issue.message}</span>
                  <button type="button" className="font-label text-label-sm text-accent-red hover:underline" onClick={() => onJump(step)}>
                    Go to {step}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <section className="flex flex-col gap-gutter-sm">
        <h3 className="font-title text-title-md text-cloud">What buyers will read</h3>
        {terms ? (
          <ul className="flex flex-col gap-gutter-sm rounded-sm border border-slate bg-obsidian p-gutter-md font-body text-body-md text-cloud">
            {terms.targetCapitalMinor > 0 ? <li>{batchRuleSentence(terms.targetCapitalMinor, terms.cutoffAt)}</li> : null}
            {policy ? <li>{holdSentence(policy, batch.paymentMode)}</li> : null}
            <li>{refundSentence(batch.closeAt ?? terms.cutoffAt)}</li>
            <li>{dispatchSentence(terms)}</li>
          </ul>
        ) : null}
      </section>

      <section className="flex flex-col gap-gutter-sm">
        <h3 className="font-title text-title-md text-cloud">When you are paid</h3>
        {policy ? <p className="font-body text-body-md text-cloud">{sellerReleaseSentence(policy, net.atCapitalMinor)}</p> : null}
        <DataTable
          caption="Payout stages at the batch goal"
          columns={['Stage', 'Share', 'Amount at goal', 'Released when']}
          rows={net.tranches.map((tranche) => ({
            key: tranche.kind,
            cells: [TRANCHE_LABELS[tranche.kind], formatBpsPercent(tranche.bps), <Money key="a" minor={tranche.amountMinor} />, tranche.releasedWhen],
          }))}
        />
        {policy && policy.advanceBps === 0 ? <p className="font-label text-label-sm text-muted">{buyerReleaseSentence(policy)}</p> : null}
      </section>

      <section className="flex flex-col gap-gutter-sm">
        <h3 className="font-title text-title-md text-cloud">What you receive at the goal</h3>
        <DataTable
          caption="Net proceeds at the batch goal"
          columns={['', 'Amount']}
          rows={net.lines.map((line) => ({
            key: line.code,
            cells: [line.code === 'NET' ? <strong key="l">{line.label}</strong> : line.label, <Money key="a" minor={line.amountMinor} signed={line.code !== 'GROSS' && line.code !== 'NET'} />],
          }))}
        />
        <p className="font-label text-label-sm text-muted">
          Illustrated at <Money minor={net.atCapitalMinor} paise="never" />, with {formatBpsPercent(net.commissionBps)} commission. Actual amounts depend on what buyers pre-order and refunds.
        </p>
      </section>

      {canSubmit ? (
        <section className="flex flex-col gap-gutter-sm">
          <Textarea id="b-note" label="Note to reviewer (optional)" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          <CheckboxField
            id="b-ack"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            label={
              <>
                I understand that at the goal I would receive about <Money minor={net.netMinor} /> after fees and taxes, paid in the stages above, and that buyers are refunded in full if the goal isn&apos;t met.
              </>
            }
          />
          <Notice error={submitError} />
          <div className="flex flex-wrap gap-gutter-sm">
            <Button disabled={!acknowledged || blockers.length > 0} loading={submitting} onClick={() => onSubmit(note)}>
              Submit for review
            </Button>
            <Button variant="ghost" onClick={onReload}>
              Refresh preview
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
