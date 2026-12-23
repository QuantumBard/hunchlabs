'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, UploadCloud } from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import {
  Badge,
  Button,
  Card,
  CheckboxField,
  Input,
  Select,
  StatePanel,
  StepperBar,
  formatInrMinor,
} from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';
import { computeCampaignEstimateInr } from '@/lib/mock-service';

const WIZARD_STEPS = [
  { id: 'objective', label: 'Batch Goal' },
  { id: 'experiment', label: 'Order Tiers' },
  { id: 'audience', label: 'Dispatch Zones' },
  { id: 'assets', label: 'Pack Assets' },
  { id: 'budget', label: 'Escrow & Credits' },
  { id: 'disclosures', label: 'Buyer Terms' },
  { id: 'review', label: 'Review' },
];

type ObjectiveChoice =
  | 'PACKAGING_TEST'
  | 'PRICE_ACCEPTANCE'
  | 'CONCEPT_TEST'
  | 'FEATURE_PRIORITISATION'
  | 'PROBLEM_DISCOVERY'
  | 'MESSAGE_TEST';

function CampaignWizardContent() {
  const params = useParams<{ orgSlug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const { snapshot, can, createCampaign, notify } = useWorkspace();

  const canWrite = can(PERMISSIONS.CAMPAIGN_WRITE);
  const activeOrg =
    snapshot.organisations.find((o) => o.slug === orgSlug) ?? snapshot.organisations[0];
  const orgProjects = snapshot.projects.filter((p) => p.organisationId === activeOrg?.id);
  const initialProjectId = searchParams.get('projectId') ?? orgProjects[0]?.id ?? '';

  const [stepIdx, setStepIdx] = useState(0);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [name, setName] = useState('Baked Millet Chips — First Batch C');
  const [objective, setObjective] = useState<ObjectiveChoice>('PACKAGING_TEST');
  const [hypothesis, setHypothesis] = useState(
    'Lock ₹98,000+ Assured Batch Capital across 200 whole-order cartons at ₹490 before co-packing dispatch.',
  );
  const [recruitmentSource, setRecruitmentSource] = useState<'BYOA' | 'HUNCHLABS_PANEL'>(
    'HUNCHLABS_PANEL',
  );
  const [targetCompletes, setTargetCompletes] = useState(100);
  const [cities, setCities] = useState('Bengaluru, Mumbai, Pune');
  const [disclosureConfirmed, setDisclosureConfirmed] = useState(true);
  const [draftSavedBanner, setDraftSavedBanner] = useState(false);

  if (!canWrite) {
    return (
      <div className="min-h-screen bg-obsidian text-cloud p-gutter-lg flex items-center justify-center">
        <StatePanel
          kind="permission"
          title="Batch Manager, Admin, or Owner role required"
          description="Your current role cannot create or edit pre-order batches."
          actionLabel="Back to workspace"
          actionHref={`/workspace/${orgSlug}`}
          className="max-w-lg w-full"
        />
      </div>
    );
  }

  const estimate = computeCampaignEstimateInr({ recruitmentSource, targetCompletes });
  const shortCredits = Math.max(0, estimate.requiredCredits - snapshot.availableCredits);

  function handleSaveDraft() {
    if (!projectId) {
      notify('Please create a product SKU before saving a pre-order batch draft.');
      return;
    }
    const created = createCampaign(projectId, {
      name: name.trim() || 'Untitled Pre-order Batch',
      objective,
      researchMethod: 'SURVEY',
      recruitmentSource,
      targetCompletes,
      hypothesis,
    });
    setDraftSavedBanner(true);
    router.push(`/workspace/${orgSlug}/campaigns/${created.id}/budget`);
  }

  return (
    <div className="min-h-screen flex flex-col justify-between bg-obsidian text-cloud">
      <header className="sticky top-0 z-40 border-b border-slate bg-carbon/95 backdrop-blur-md px-gutter-md md:px-gutter-xl py-3">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <Link
                href={`/workspace/${orgSlug}/projects`}
                aria-label="Back to Projects"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate bg-obsidian text-cloud hover:border-muted"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </Link>
              <div>
                <span className="font-title text-title-md text-cloud block">{name}</span>
                <span className="font-label text-label-sm text-muted">
                  Status: Draft · Autosaved
                </span>
              </div>
            </div>

            <div className="flex items-center gap-gutter-sm">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDraftSavedBanner(true);
                  notify('Pre-order batch draft saved.');
                }}
              >
                Save draft
              </Button>
              <Link
                href={`/workspace/${orgSlug}/campaigns/${snapshot.campaigns[0]?.id ?? 'new'}/editor`}
                className="hidden sm:inline-flex rounded-full border border-slate bg-obsidian px-gutter-md py-2 font-label text-label-sm text-accent-red hover:border-accent-red"
              >
                Open order editor
              </Link>
            </div>
          </div>

          <StepperBar
            steps={WIZARD_STEPS}
            activeIndex={stepIdx}
            onSelectStep={(idx) => setStepIdx(idx)}
          />
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto p-gutter-md md:p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-8 flex flex-col gap-gutter-lg">
          {draftSavedBanner ? (
            <div className="rounded-sm bg-carbon border border-slate px-gutter-md py-2 font-label text-label-sm text-cloud">
              Draft saved. You can return anytime from Product SKUs.
            </div>
          ) : null}

          {stepIdx === 0 ? (
            <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-cloud">
                1. Batch Capital &amp; Dispatch Goal
              </h1>
              <p className="font-body text-body-md text-muted">
                Set your pre-order value and Assured Batch Capital floor before starting your first
                production run.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <Select
                  id="camp-proj"
                  label="Linked product SKU"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  {orgProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
                <Input
                  id="camp-name"
                  label="Batch name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                {[
                  {
                    id: 'PACKAGING_TEST' as const,
                    title: 'Whole-Order Carton Dispatch',
                    desc: 'Consolidate master cartons for batch release',
                  },
                  {
                    id: 'PRICE_ACCEPTANCE' as const,
                    title: 'Pre-Order Value & Slab Lock',
                    desc: 'Set INR unit/case tiers to lock Batch Capital',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setObjective(opt.id)}
                    className={`text-left rounded-md bg-obsidian border p-gutter-md ${
                      objective === opt.id
                        ? 'border-accent-red'
                        : 'border-slate hover:border-muted'
                    }`}
                  >
                    <span className="font-title text-title-md text-cloud block">{opt.title}</span>
                    <span className="font-body text-body-md text-muted">{opt.desc}</span>
                  </button>
                ))}
              </div>
              <Input
                id="camp-hyp"
                label="Assured Batch Capital target & dispatch rule"
                required
                value={hypothesis}
                onChange={(e) => setHypothesis(e.target.value)}
              />
            </Card>
          ) : null}

          {stepIdx === 1 ? (
            <Card className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-cloud">
                2. Order tiers &amp; dispatch configuration
              </h1>
              <p className="font-body text-body-md text-muted">
                Configure pre-order carton options, INR unit pricing, and dispatch notes in the
                Order Flow Editor.
              </p>
              <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
                <div>
                  <span className="font-title text-title-md text-cloud block">
                    Millet Chips Whole-Order Pre-order v2.1
                  </span>
                  <span className="font-label text-label-sm text-muted">
                    4 order steps · 1 dispatch zone check · ~3 min checkout
                  </span>
                </div>
                <Link
                  href={`/workspace/${orgSlug}/campaigns/${snapshot.campaigns[0]?.id ?? 'new'}/editor`}
                  className="rounded-full border border-slate bg-carbon px-gutter-md py-2 font-label text-label-sm text-cloud hover:border-accent-red"
                >
                  Edit order steps
                </Link>
              </div>
            </Card>
          ) : null}

          {stepIdx === 2 ? (
            <Card className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-cloud">
                3. Buyer channel &amp; dispatch quotas
              </h1>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <Select
                  id="aud-source"
                  label="Buyer channel"
                  value={recruitmentSource}
                  onChange={(e) =>
                    setRecruitmentSource(e.target.value as 'BYOA' | 'HUNCHLABS_PANEL')
                  }
                >
                  <option value="BYOA">BYOA (Own buyer list)</option>
                  <option value="HUNCHLABS_PANEL">HunchLabs Buyer Network</option>
                </Select>
                <Input
                  id="aud-n"
                  label="Target whole-order lots (MOQ)"
                  type="number"
                  min={10}
                  max={1000}
                  value={targetCompletes}
                  onChange={(e) => setTargetCompletes(Math.max(10, Number(e.target.value) || 10))}
                />
                <Input
                  id="aud-city"
                  label="Serviceable dispatch hubs"
                  value={cities}
                  onChange={(e) => setCities(e.target.value)}
                />
              </div>
            </Card>
          ) : null}

          {stepIdx === 3 ? (
            <Card className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-cloud">
                4. Product mockups &amp; carton sheets
              </h1>
              <div className="rounded-md border border-dashed border-slate bg-obsidian p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
                <UploadCloud className="w-7 h-7 text-accent-red" aria-hidden="true" />
                <span className="font-body text-body-md text-cloud">
                  Pouch_Variant_A.jpg attached (1.2 MB)
                </span>
                <span className="font-label text-label-sm text-muted">
                  Optimised for mobile buyer pre-order checkout
                </span>
              </div>
            </Card>
          ) : null}

          {stepIdx === 4 ? (
            <Card className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-cloud">
                5. Batch escrow &amp; credits
              </h1>
              <p className="font-body text-body-md text-muted">
                Available balance:{' '}
                <strong className="text-cloud tabular-nums">{snapshot.availableCredits} credits</strong>
                . Required for {targetCompletes} whole-order lots ({recruitmentSource}):{' '}
                <strong className="text-accent-red tabular-nums">
                  {estimate.requiredCredits} credits
                </strong>
                .
              </p>
              {shortCredits > 0 ? (
                <div className="rounded-sm bg-primary-container/60 border border-error p-gutter-md font-body text-body-md text-on-primary-container">
                  Insufficient credits (short by {shortCredits} credits). Switch to Own Buyer List
                  or top up credits before launch.
                </div>
              ) : (
                <div className="rounded-sm bg-obsidian border border-success p-gutter-md font-body text-body-md text-cloud">
                  Credit balance covers this pre-order batch configuration.
                </div>
              )}
            </Card>
          ) : null}

          {stepIdx === 5 ? (
            <Card className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-cloud">
                6. Dispatch window &amp; buyer protection terms
              </h1>
              <CheckboxField
                id="disc-check"
                checked={disclosureConfirmed}
                onChange={(e) => setDisclosureConfirmed(e.target.checked)}
                label="Include standard HunchLabs Assured Batch Capital disclosure and buyer refund protection notice."
              />
            </Card>
          ) : null}

          {stepIdx === 6 ? (
            <Card className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-cloud">
                7. Review &amp; create batch draft
              </h1>
              <p className="font-body text-body-md text-muted">
                Save this pre-order batch draft to inspect the mobile buyer checkout, dispatch hub
                quotas, and submit for underwriting review.
              </p>
              <Button onClick={handleSaveDraft}>Create batch draft &amp; review escrow</Button>
            </Card>
          ) : null}

          <div className="flex items-center justify-between gap-gutter-md">
            <Button
              variant="secondary"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            >
              Previous step
            </Button>
            {stepIdx < WIZARD_STEPS.length - 1 ? (
              <Button onClick={() => setStepIdx((i) => Math.min(WIZARD_STEPS.length - 1, i + 1))}>
                Next step
              </Button>
            ) : (
              <Button onClick={handleSaveDraft}>Save &amp; continue</Button>
            )}
          </div>
        </div>

        {/* Sticky Summary Card */}
        <aside className="lg:col-span-4 rounded-md bg-carbon border border-slate red-edge-top p-gutter-lg flex flex-col gap-gutter-md lg:sticky lg:top-32">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-cloud">Batch launch quote summary</h2>
            <Badge tone="neutral">Estimate only</Badge>
          </div>
          <div className="divide-y divide-slate font-body text-body-md">
            <div className="py-2 flex justify-between">
              <span className="text-muted">Buyer channel</span>
              <span className="text-cloud">{recruitmentSource}</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-muted">Target whole-order lots</span>
              <span className="text-cloud tabular-nums">{targetCompletes} cartons</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-muted">Batch setup fee</span>
              <span className="text-cloud tabular-nums">
                {formatInrMinor(estimate.serviceFeeMinor)}
              </span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-muted">Buyer escrow + dispatch QA</span>
              <span className="text-cloud tabular-nums">
                {formatInrMinor(estimate.incentiveMinor + estimate.panelRecruitmentMinor)}
              </span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-muted">GST (18%)</span>
              <span className="text-cloud tabular-nums">{formatInrMinor(estimate.gstMinor)}</span>
            </div>
            <div className="py-2.5 flex justify-between font-title text-title-md">
              <span className="text-cloud">Estimated total</span>
              <span className="text-accent-red tabular-nums">
                {formatInrMinor(estimate.totalMinor)}
              </span>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

export default function CampaignWizardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-obsidian text-cloud flex items-center justify-center font-body text-body-md">
          Loading campaign wizard...
        </div>
      }
    >
      <CampaignWizardContent />
    </Suspense>
  );
}
