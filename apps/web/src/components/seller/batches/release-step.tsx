'use client';

import { Plus, Trash2 } from 'lucide-react';
import { BATCH_LIMITS, MAX_ADVANCE_BPS_BY_TIER } from '@hunchlabs/contracts';
import { Button, Input, Select, Textarea, formatBpsPercent, formatInr, parseInrToMinor } from '@hunchlabs/ui';
import { returnPolicySummary, sellerReleaseSentence } from '@/lib/public-data/claims';
import { draftKey, releasePolicyFromDraft, type BatchDraft, type SellerContext, type WizardErrors } from '../model/batch-wizard';

/**
 * Payout stages and policies (Plan 02 §6.4). The seller picks the advance (≤ tier ceiling) and the
 * holdback; dispatch is the rest. The binding wording comes from the API preview on the Review step.
 */
export function ReleaseStep({ draft, update, errors, ctx, disabled }: { draft: BatchDraft; update: (patch: Partial<BatchDraft>) => void; errors: WizardErrors; ctx: SellerContext; disabled: boolean }) {
  const policy = releasePolicyFromDraft(draft);
  const ceiling = Math.min(ctx.maxAdvanceBps, MAX_ADVANCE_BPS_BY_TIER[ctx.tier]);
  const goal = parseInrToMinor(draft.goal) ?? 0;
  const sumOk = policy.advanceBps + policy.holdbackBps <= 10_000;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-3" disabled={disabled}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">When you are paid</legend>
        <Input
          id="b-advance"
          label="At goal met (%)"
          inputMode="decimal"
          value={draft.advancePct}
          onChange={(e) => update({ advancePct: e.target.value })}
          error={errors.advancePct}
          hint={ceiling > 0 ? `Up to ${formatBpsPercent(ceiling)}, only against a verified supplier order. 0 means you are paid when you ship.` : 'Advances unlock as your track record grows.'}
        />
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-cloud">When you ship (%)</span>
          <span className="flex min-h-[44px] items-center rounded-sm border border-slate bg-carbon px-3 font-body text-body-md text-cloud">{sumOk ? formatBpsPercent(policy.dispatchBps) : '—'}</span>
          <span className="font-label text-label-sm text-muted">The rest, at first handover to the courier.</span>
        </div>
        <Input id="b-holdback" label="After delivery (%)" inputMode="decimal" value={draft.holdbackPct} onChange={(e) => update({ holdbackPct: e.target.value })} error={errors.holdbackPct} hint={`Released after the return window. Default ${formatBpsPercent(BATCH_LIMITS.defaultHoldbackBps)}.`} />
      </fieldset>
      {sumOk ? <p className="font-body text-body-md text-cloud">{sellerReleaseSentence(policy, goal)}</p> : null}
      {policy.advanceBps > 0 ? (
        <p className="font-body text-body-md text-muted">
          With an advance, each pre-order is limited to {formatInr(BATCH_LIMITS.maxPreorderTotalWithAdvanceMinor, { paise: 'never' })} including delivery.
        </p>
      ) : null}

      <fieldset className="flex flex-col gap-gutter-sm" disabled={disabled}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Returns</legend>
        <Select id="b-return" label="Return policy" required value={draft.returnPolicyCode} onChange={(e) => update({ returnPolicyCode: e.target.value })} error={errors.returnPolicyCode}>
          <option value="">Choose…</option>
          {ctx.allowedReturnPolicyCodes.map((code) => (
            <option key={code} value={code}>
              {returnPolicySummary(code)}
            </option>
          ))}
        </Select>
        <p className="font-body text-body-md text-muted">Refunds when the goal isn&apos;t met, for cancellations and for late dispatch follow the platform standard policy. You can&apos;t change it.</p>
      </fieldset>

      <fieldset className="flex flex-col gap-gutter-sm" disabled={disabled}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Questions buyers ask (optional)</legend>
        {draft.faq.map((item, index) => (
          <div key={item.key} className="grid grid-cols-1 gap-gutter-sm rounded-sm border border-slate p-gutter-sm md:grid-cols-[1fr_2fr_auto]">
            <Input id={`faq-q-${index}`} label="Question" value={item.q} onChange={(e) => update({ faq: draft.faq.map((f, i) => (i === index ? { ...f, q: e.target.value } : f)) })} error={errors[`faq.${index}.q`]} />
            <Textarea id={`faq-a-${index}`} label="Answer" rows={2} value={item.a} onChange={(e) => update({ faq: draft.faq.map((f, i) => (i === index ? { ...f, a: e.target.value } : f)) })} error={errors[`faq.${index}.a`]} />
            <Button size="sm" variant="ghost" aria-label="Remove question" onClick={() => update({ faq: draft.faq.filter((_, i) => i !== index) })}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {draft.faq.length < 20 ? (
          <div>
            <Button size="sm" variant="secondary" onClick={() => update({ faq: [...draft.faq, { key: draftKey('faq'), q: '', a: '' }] })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add question
            </Button>
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}
