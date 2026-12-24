'use client';

import { useState } from 'react';
import type { SellerProfileDto, SellerVerificationDto, VerificationChecklistItem, VerificationChecklistItemCode } from '@hunchlabs/contracts';
import { AlertCircle, Check } from 'lucide-react';
import { Card, cn, type WizardStep, type WizardStepState } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { AgreementsStep } from '@/components/seller/onboarding/agreements-step';
import { BusinessStep } from '@/components/seller/onboarding/business-step';
import { ContactsStep } from '@/components/seller/onboarding/contacts-step';
import { DocumentsStep } from '@/components/seller/onboarding/documents-step';
import { PayoutStep } from '@/components/seller/onboarding/payout-step';
import { SubmitStep } from '@/components/seller/onboarding/submit-step';
import { QueryState } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';

type StepId = 'business' | 'contacts' | 'documents' | 'payout' | 'agreements' | 'submit';

const STEPS: ReadonlyArray<{ id: StepId; label: string; items: readonly VerificationChecklistItemCode[]; description: string }> = [
  { id: 'business', label: 'Business', items: ['PAN_VERIFIED', 'GST_OR_ENROLMENT', 'CIN_LLPIN_ACTIVE', 'ADDRESSES_COMPLETE'], description: 'Legal name, PAN, GST status and addresses.' },
  { id: 'contacts', label: 'Contacts', items: ['SUPPORT_GRIEVANCE_CONTACTS'], description: 'Support and grievance contacts buyers see on every batch page.' },
  { id: 'documents', label: 'Documents', items: ['CATEGORY_LICENCES'], description: 'Business documents and category licences such as FSSAI.' },
  { id: 'payout', label: 'Payout account', items: ['PAYOUT_ACCOUNT_VERIFIED'], description: 'The bank account that receives your payouts.' },
  { id: 'agreements', label: 'Agreements', items: ['AGREEMENTS_ACCEPTED'], description: 'The seller agreement and undertakings.' },
  { id: 'submit', label: 'Submit', items: [], description: 'Check everything and send it for review.' },
];

const TAB_CLASSES: Record<WizardStepState, string> = {
  complete: 'border-accent-red/50 bg-obsidian text-cloud',
  current: 'border-dark-primary bg-dark-primary text-dark-on-primary',
  upcoming: 'border-slate bg-obsidian text-muted hover:text-cloud',
  error: 'border-error bg-primary-container text-on-primary-container',
  locked: 'border-slate bg-obsidian text-muted opacity-60',
};

const TAB_STATE_TEXT: Record<WizardStepState, string> = {
  complete: 'done',
  current: 'current step',
  upcoming: 'to do',
  error: 'needs attention',
  locked: 'locked',
};

function stepState(items: readonly VerificationChecklistItemCode[], checklist: readonly VerificationChecklistItem[], current: boolean): WizardStepState {
  if (current) return 'current';
  const relevant = checklist.filter((item) => items.includes(item.code));
  if (relevant.some((item) => item.status === 'FAILED')) return 'error';
  if (relevant.length > 0 && relevant.every((item) => item.status === 'PASSED' || item.status === 'NOT_APPLICABLE' || item.status === 'PENDING')) return 'complete';
  return 'upcoming';
}

/** KYB onboarding (Plan 02 §3.1 steps 2–7). Every step saves on its own; submit is the last step. */
export default function SellerOnboardingPage() {
  const { api, orgSlug } = useSellerOrg();
  const profile = useApiQuery<SellerProfileDto>(`seller-profile:${orgSlug}`, (signal) => api.sellers.profile({ signal }));
  const verification = useApiQuery<SellerVerificationDto>(`verification:${orgSlug}`, (signal) => api.sellers.verification({ signal }));
  const [step, setStep] = useState<StepId>('business');
  const checklist = verification.data?.checklist ?? [];
  const steps: WizardStep[] = STEPS.map((item) => ({
    id: item.id,
    label: item.label,
    state: item.id === 'submit' ? (step === 'submit' ? 'current' : 'upcoming') : stepState(item.items, checklist, item.id === step),
  }));
  const active = STEPS.find((item) => item.id === step) ?? STEPS[0]!;

  const refresh = () => verification.reload();

  return (
    <WorkspaceShell pageTitle="Verification">
      <Card className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-md text-cloud">Verify your business</h2>
          <p className="max-w-prose font-body text-body-md text-muted">
            Buyers see your verified business details on every batch page. Each step saves on its own, so you can come back any time.
          </p>
        </div>
        {/* Every step is reachable: sellers often fill them out of order. */}
        <div className="flex gap-gutter-sm overflow-x-auto pb-1" role="tablist" aria-label="Verification steps">
          {steps.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`kyb-tab-${item.id}`}
              aria-selected={item.id === step}
              aria-controls="kyb-panel"
              onClick={() => setStep(item.id as StepId)}
              className={cn(
                'flex shrink-0 items-center gap-gutter-xs rounded-full border px-3 py-1.5 font-label text-label-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-red',
                TAB_CLASSES[item.state],
              )}
            >
              {item.state === 'complete' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
              {item.state === 'error' ? <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> : null}
              <span>
                {index + 1}. {item.label}
              </span>
              <span className="sr-only">({TAB_STATE_TEXT[item.state]})</span>
            </button>
          ))}
        </div>
      </Card>

      <Card className="flex flex-col gap-gutter-lg" role="tabpanel" id="kyb-panel" aria-labelledby={`kyb-tab-${active.id}`}>
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-title text-title-lg text-cloud">{active.label}</h2>
          <p className="font-body text-body-md text-muted">{active.description}</p>
        </div>
        <QueryState query={profile} loadingLabel="Loading your business details">
          {(data) => {
            switch (step) {
              case 'business':
                return (
                  <BusinessStep
                    key={data.updatedAt}
                    profile={data}
                    onSaved={(next) => {
                      profile.setData(next);
                      refresh();
                    }}
                  />
                );
              case 'contacts':
                return (
                  <ContactsStep
                    key={data.updatedAt}
                    profile={data}
                    onSaved={(next) => {
                      profile.setData(next);
                      refresh();
                    }}
                  />
                );
              case 'documents':
                return <DocumentsStep entity={data.legalEntityType} />;
              case 'payout':
                return <PayoutStep />;
              case 'agreements':
                return <AgreementsStep />;
              case 'submit':
                return (
                  <QueryState query={verification} loadingLabel="Loading checklist">
                    {(v) => <SubmitStep verification={v} onSubmitted={(next) => verification.setData(next)} />}
                  </QueryState>
                );
            }
          }}
        </QueryState>
      </Card>
    </WorkspaceShell>
  );
}
