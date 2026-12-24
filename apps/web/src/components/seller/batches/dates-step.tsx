'use client';

import { BATCH_LIMITS } from '@hunchlabs/contracts';
import { Input } from '@hunchlabs/ui';
import { formatCutoff, formatIstDate, istEndOfDayIso } from '@/lib/public-data/format';
import { dispatchDeadlineFromDraft, type BatchDraft, type WizardErrors } from '../model/batch-wizard';

/** Dates (Plan 02 §5.1–5.2). Cutoff is always 11:59 pm IST on the chosen day. */
export function DatesStep({ draft, update, errors, disabled }: { draft: BatchDraft; update: (patch: Partial<BatchDraft>) => void; errors: WizardErrors; disabled: boolean }) {
  const cutoffIso = draft.cutoffOn ? istEndOfDayIso(draft.cutoffOn) : null;
  const deadline = dispatchDeadlineFromDraft(draft);
  return (
    <div className="flex flex-col gap-gutter-md">
      <p className="font-body text-body-md text-muted">
        Batches stay open {BATCH_LIMITS.minLiveWindowDays}–{BATCH_LIMITS.maxLiveWindowDays} days. Production should start within {BATCH_LIMITS.maxProductionStartAfterCutoffDays} days of the cutoff, and the last dispatch can be at most {BATCH_LIMITS.maxDispatchAfterCutoffDays} days after it.
      </p>
      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={disabled}>
        <Input id="b-opens" type="date" label="Opens on" required value={draft.opensOn} onChange={(e) => update({ opensOn: e.target.value })} error={errors.opensOn} hint="Opens at 12:00 am IST. It goes live only after review and when you publish." />
        <Input id="b-cutoff" type="date" label="Cutoff" required value={draft.cutoffOn} onChange={(e) => update({ cutoffOn: e.target.value })} error={errors.cutoffOn} hint={cutoffIso ? `Pre-orders close at ${formatCutoff(cutoffIso)}.` : 'Pre-orders close at 11:59 pm IST on this day.'} />
        <Input id="b-production" type="date" label="Production starts" required value={draft.productionStartOn} onChange={(e) => update({ productionStartOn: e.target.value })} error={errors.productionStartOn} />
        <div />
        <Input id="b-dispatch-from" type="date" label="First dispatch" required value={draft.dispatchFromOn} onChange={(e) => update({ dispatchFromOn: e.target.value })} error={errors.dispatchFromOn} />
        <Input id="b-dispatch-by" type="date" label="Last dispatch" required value={draft.dispatchByOn} onChange={(e) => update({ dispatchByOn: e.target.value })} error={errors.dispatchByOn} />
      </fieldset>
      {errors.dates ? <p className="font-label text-label-sm text-accent-red">{errors.dates}</p> : null}
      {deadline ? (
        <p className="font-body text-body-md text-cloud">
          Buyers are told: if it hasn&apos;t shipped by {formatIstDate(deadline)}, they get a full refund.
        </p>
      ) : null}
    </div>
  );
}
