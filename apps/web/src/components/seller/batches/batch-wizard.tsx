'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Check } from 'lucide-react';
import type { BatchDetailDto, BatchPreviewDto, ProductDetailDto, SellerProfileDto, SellerVerificationDto } from '@hunchlabs/contracts';
import { Button, Card, cn } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { apiFieldErrors } from '@/lib/api/errors';
import {
  BATCH_WIZARD_STEPS,
  draftFromTerms,
  emptyBatchDraft,
  mapServerFieldErrors,
  stepForField,
  stepHasErrors,
  termsPatchForStep,
  tiersBodyFromDraft,
  validateStep,
  zonesBodyFromDraft,
  type BatchDraft,
  type BatchWizardStepId,
  type SellerContext,
  type WizardErrors,
} from '../model/batch-wizard';
import { Notice, useAction } from '../ui';
import { DatesStep } from './dates-step';
import { GoalStep } from './goal-step';
import { ReleaseStep } from './release-step';
import { ReviewStep } from './review-step';
import { TiersStep } from './tiers-step';
import { ZonesStep } from './zones-step';

const STEP_HELP: Record<BatchWizardStepId, string> = {
  goal: 'How much the batch must raise, and how many units you can make.',
  tiers: 'What buyers can choose: pack sizes and prices.',
  zones: 'Where you deliver and what delivery costs.',
  dates: 'When pre-orders open and close, and when it ships.',
  release: 'When you are paid, returns and FAQs.',
  review: 'Check the buyer-facing terms and your payout, then submit.',
};

export interface BatchWizardProps {
  batch: BatchDetailDto;
  product: ProductDetailDto;
  verification: SellerVerificationDto;
  profile: SellerProfileDto | null;
  returnPolicyCodes: readonly string[];
  onBatchChanged: () => void;
}

/** Batch builder (Plan 02 §5.1–5.2, §12): each step saves to the DRAFT terms version. */
export function BatchWizard({ batch, product, verification, profile, returnPolicyCodes, onBatchChanged }: BatchWizardProps) {
  const router = useRouter();
  const { api, basePath, can } = useSellerOrg();
  const { notify } = useNotify();
  const save = useAction();
  const submit = useAction();
  const editable = can('batch:write') && (batch.status === 'DRAFT' || batch.status === 'CHANGES_REQUESTED');
  const firstVariant = product.variants.find((variant) => variant.status === 'ACTIVE')?.id ?? '';
  const [draft, setDraft] = useState<BatchDraft>(() => {
    const terms = batch.draftTerms ?? batch.terms;
    if (!terms) return emptyBatchDraft({ returnPolicyCode: returnPolicyCodes[0] ?? '', variantId: firstVariant });
    const fromTerms = draftFromTerms(terms);
    if (!fromTerms.returnPolicyCode && returnPolicyCodes[0]) fromTerms.returnPolicyCode = returnPolicyCodes[0];
    return fromTerms;
  });
  const [step, setStep] = useState<BatchWizardStepId>('goal');
  const [errors, setErrors] = useState<WizardErrors>({});
  const [dirty, setDirty] = useState<ReadonlySet<BatchWizardStepId>>(new Set());
  const [saved, setSaved] = useState<ReadonlySet<BatchWizardStepId>>(new Set());
  const [previewVersion, setPreviewVersion] = useState(0);

  const ctx: SellerContext = useMemo(
    () => ({
      tier: verification.tier,
      maxBatchTargetMinor: verification.capabilities.maxBatchTargetMinor,
      maxAdvanceBps: verification.capabilities.maxAdvanceBps,
      variantMrpMinor: Object.fromEntries(product.variants.map((variant) => [variant.id, variant.mrpMinor])),
      allowedReturnPolicyCodes: returnPolicyCodes,
    }),
    [verification, product.variants, returnPolicyCodes],
  );

  const preview = useApiQuery<BatchPreviewDto>(step === 'review' ? `batch-preview:${batch.id}:${previewVersion}` : null, (signal) => api.batches.preview(batch.id, { signal }));

  const update = (patch: Partial<BatchDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setDirty((current) => new Set(current).add(step));
  };

  /** Validates and saves the current step. Resolves true when there is nothing left to save. */
  async function saveStep(target: BatchWizardStepId): Promise<boolean> {
    if (!editable || target === 'review' || !dirty.has(target)) return true;
    const stepErrors = validateStep(target, draft, ctx);
    if (Object.keys(stepErrors).length) {
      setErrors(stepErrors);
      return false;
    }
    const result = await save.run(async () => {
      if (target === 'tiers') return api.batches.replaceTiers(batch.id, tiersBodyFromDraft(draft));
      if (target === 'zones') return api.batches.replaceZones(batch.id, zonesBodyFromDraft(draft));
      const patch = termsPatchForStep(target, draft);
      return patch ? api.batches.updateTerms(batch.id, patch) : null;
    });
    if (!result.ok) {
      setErrors(mapServerFieldErrors(apiFieldErrors(result.error)));
      return false;
    }
    setErrors({});
    setDirty((current) => {
      const next = new Set(current);
      next.delete(target);
      return next;
    });
    setSaved((current) => new Set(current).add(target));
    onBatchChanged();
    return true;
  }

  async function goTo(next: BatchWizardStepId) {
    if (next === step) return;
    if (await saveStep(step)) {
      setStep(next);
      if (next === 'review') setPreviewVersion((v) => v + 1);
    }
  }

  async function onContinue() {
    const index = BATCH_WIZARD_STEPS.findIndex((item) => item.id === step);
    const next = BATCH_WIZARD_STEPS[index + 1]?.id;
    if (next) await goTo(next);
  }

  async function onSubmit(note: string) {
    const result = await submit.run(() => api.batches.submit(batch.id, { acknowledgeNetProceeds: true, ...(note.trim() ? { noteToReviewer: note.trim() } : {}) }));
    if (result.ok) {
      notify('Submitted for review. We usually reply within 2 working days.');
      router.push(`${basePath}/batches/${batch.id}`);
    } else {
      const fieldErrors = mapServerFieldErrors(apiFieldErrors(result.error));
      if (Object.keys(fieldErrors).length) {
        setErrors(fieldErrors);
        setPreviewVersion((v) => v + 1);
      }
    }
  }

  const stepState = (id: BatchWizardStepId) => {
    if (id === step) return 'current' as const;
    if (stepHasErrors(id, errors)) return 'error' as const;
    if (saved.has(id) || (id !== 'review' && Object.keys(validateStep(id, draft, ctx)).length === 0)) return 'complete' as const;
    return 'upcoming' as const;
  };

  const homeStateCode = profile?.registeredAddress?.stateCode ?? null;
  const interStateAllowed = profile?.gstMode !== 'UNREGISTERED_ENROLLED';

  return (
    <div className="flex flex-col gap-gutter-lg">
      <nav aria-label="Batch steps" className="overflow-x-auto">
        <ol className="flex gap-gutter-sm pb-1">
          {BATCH_WIZARD_STEPS.map((item, index) => {
            const state = stepState(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={state === 'current' ? 'step' : undefined}
                  onClick={() => void goTo(item.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-gutter-xs rounded-full border px-3 py-1.5 font-label text-label-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-red',
                    state === 'current' && 'border-dark-primary bg-dark-primary text-dark-on-primary',
                    state === 'complete' && 'border-accent-red/50 bg-obsidian text-cloud',
                    state === 'error' && 'border-error bg-primary-container text-on-primary-container',
                    state === 'upcoming' && 'border-slate bg-obsidian text-muted hover:text-cloud',
                  )}
                >
                  {state === 'complete' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  {state === 'error' ? <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  {index + 1}. {item.label}
                  {dirty.has(item.id) ? <span className="sr-only">(unsaved)</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <Card className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-title text-title-lg text-cloud">{BATCH_WIZARD_STEPS.find((item) => item.id === step)?.label}</h2>
          <p className="font-body text-body-md text-muted">{STEP_HELP[step]}</p>
        </div>
        {!editable ? <Notice tone="info">These terms are locked while the batch is {batch.status.toLowerCase().replace(/_/g, ' ')}.</Notice> : null}
        {step === 'goal' ? <GoalStep draft={draft} update={update} errors={errors} ctx={ctx} disabled={!editable} /> : null}
        {step === 'tiers' ? <TiersStep draft={draft} update={update} errors={errors} variants={product.variants} disabled={!editable} /> : null}
        {step === 'zones' ? <ZonesStep draft={draft} update={update} errors={errors} homeStateCode={homeStateCode} interStateAllowed={interStateAllowed} disabled={!editable} /> : null}
        {step === 'dates' ? <DatesStep draft={draft} update={update} errors={errors} disabled={!editable} /> : null}
        {step === 'release' ? <ReleaseStep draft={draft} update={update} errors={errors} ctx={ctx} disabled={!editable} /> : null}
        {step === 'review' ? (
          <ReviewStep
            batch={batch}
            preview={preview.data}
            previewError={preview.error}
            loading={preview.loading}
            onReload={() => setPreviewVersion((v) => v + 1)}
            onJump={(target) => setStep(target)}
            onSubmit={(note) => void onSubmit(note)}
            submitting={submit.pending}
            submitError={submit.error}
            canSubmit={editable && can('batch:submit')}
          />
        ) : null}
        {Object.keys(errors).length && step !== 'review' ? (
          <Notice>
            Some fields need attention
            {Object.keys(errors).some((key) => stepForField(key) !== step) ? ' (including on other steps)' : ''}.
          </Notice>
        ) : null}
        <Notice error={save.error && Object.keys(errors).length === 0 ? save.error : null} />
        {step !== 'review' ? (
          <div className="flex flex-wrap gap-gutter-sm">
            <Button loading={save.pending} onClick={() => void onContinue()}>
              {editable && dirty.has(step) ? 'Save and continue' : 'Continue'}
            </Button>
            {editable && dirty.has(step) ? (
              <Button variant="ghost" loading={save.pending} onClick={() => void saveStep(step).then((ok) => ok && notify('Saved.'))}>
                Save
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
