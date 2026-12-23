'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Shield } from 'lucide-react';
import { Badge, Button, Card, StatePanel, formatInrMinor } from '@hunchlabs/ui';
import { useWorkspace } from '@/hooks/use-workspace';
import { computeCampaignEstimateInr } from '@/lib/mock-service';

const ALLOW_LISTED_FIELDS = [
  { field: 'cityId', label: 'Dispatch hub', defaultVal: 'Metro Tier-1 (Bengaluru, Mumbai, Pune)' },
  { field: 'interest', label: 'Product category', defaultVal: 'Healthy packaged snacks' },
  { field: 'segmentKey', label: 'Order slab', defaultVal: 'Whole-order 10-pack & 20-pack lots' },
  { field: 'ageBand', label: 'Buyer group', defaultVal: 'D2C households & office pantries' },
] as const;

export default function AudienceBuilderPage() {
  const params = useParams<{ orgSlug: string; campaignId: string }>();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const campaignId = params.campaignId;
  const { snapshot, updateCampaign, notify } = useWorkspace();

  const campaign =
    snapshot.campaigns.find((c) => c.id === campaignId) ?? snapshot.campaigns[0];

  const [selectedField, setSelectedField] =
    useState<(typeof ALLOW_LISTED_FIELDS)[number]['field']>('interest');
  const [poolEstimate, setPoolEstimate] = useState(1420);

  if (!campaign) {
    return (
      <div className="min-h-screen bg-obsidian text-cloud p-gutter-lg flex items-center justify-center">
        <StatePanel
          kind="empty"
          title="Pre-order batch not found"
          description="Create or select a batch from Product SKUs first."
          actionLabel="Back to SKUs"
          actionHref={`/workspace/${orgSlug}/projects`}
        />
      </div>
    );
  }

  const estimate = computeCampaignEstimateInr(campaign);

  function toggleMatch(match: 'all' | 'any') {
    if (!campaign) return;
    updateCampaign(campaign.id, (prev) => ({
      ...prev,
      audience: { ...prev.audience, match },
    }));
  }

  function addAllowListedRule() {
    if (!campaign) return;
    const preset = ALLOW_LISTED_FIELDS.find((f) => f.field === selectedField) ?? ALLOW_LISTED_FIELDS[0];
    updateCampaign(campaign.id, (prev) => ({
      ...prev,
      audience: {
        ...prev.audience,
        rules: [
          ...prev.audience.rules,
          { field: preset.field, operator: 'in', value: [preset.defaultVal] },
        ],
      },
    }));
    setPoolEstimate((p) => Math.max(240, p - 120));
    notify(`Added dispatch rule for ${preset.label}.`);
  }

  return (
    <div className="min-h-screen flex flex-col bg-obsidian text-cloud">
      <header className="sticky top-0 z-40 border-b border-slate bg-carbon/95 backdrop-blur-md px-gutter-md md:px-gutter-xl py-3 flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href={`/workspace/${orgSlug}/campaigns/${campaign.id}/editor`}
            aria-label="Back to Order Editor"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate bg-obsidian text-cloud hover:border-muted"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <div>
            <span className="font-title text-title-md text-cloud block">
              Dispatch Zones &amp; Whole-Order Quotas
            </span>
            <span className="font-label text-label-sm text-muted">
              Serviceable hub registry · Consolidated batch routing
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => notify('Dispatch zone template saved to workspace.')}
          >
            Save zone template
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setPoolEstimate(1380);
              notify('Buyer network feasibility refreshed.');
            }}
          >
            Refresh estimate
          </Button>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto p-gutter-md md:p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-8 flex flex-col gap-gutter-lg">
          <div className="rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-center">
            <img
              src="/images/3d_audience_nodes.jpg"
              alt="3D connected obsidian dispatch hub nodes"
              className="sm:col-span-4 w-full h-36 sm:h-full object-cover"
            />
            <div className="sm:col-span-8 p-gutter-md flex items-start gap-gutter-sm">
              <Shield className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
              <p className="font-body text-body-md text-muted">
                Buyer street addresses stay isolated until your batch secures 100% Assured Batch
                Capital and enters whole-order dispatch.
              </p>
            </div>
          </div>

          <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h1 className="font-title text-title-lg text-cloud">
                Rule Group A · Dispatch Hubs &amp; Order Slabs
              </h1>
              <div className="inline-flex rounded-full border border-slate bg-obsidian p-0.5">
                {(['all', 'any'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMatch(m)}
                    className={`rounded-full px-3 py-1 font-label text-label-sm ${
                      campaign.audience.match === m
                        ? 'bg-dark-primary text-dark-on-primary'
                        : 'text-muted'
                    }`}
                  >
                    {m === 'all' ? 'AND' : 'OR'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              {campaign.audience.rules.map((rule, idx) => (
                <div
                  key={`${rule.field}-${idx}`}
                  className="rounded-sm bg-obsidian border border-slate p-gutter-md grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-center"
                >
                  <span className="font-label text-label-sm text-cloud">{rule.field}</span>
                  <span className="font-label text-label-sm text-muted">{rule.operator}</span>
                  <span className="font-body text-body-md text-cloud">
                    {Array.isArray(rule.value) ? rule.value.join(', ') : rule.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <select
                aria-label="Allow-listed rule field"
                value={selectedField}
                onChange={(e) =>
                  setSelectedField(e.target.value as (typeof ALLOW_LISTED_FIELDS)[number]['field'])
                }
                className="min-h-[40px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-label text-label-sm"
              >
                {ALLOW_LISTED_FIELDS.map((item) => (
                  <option key={item.field} value={item.field}>
                    {item.label} ({item.defaultVal})
                  </option>
                ))}
              </select>
              <Button variant="secondary" size="sm" onClick={addAllowListedRule}>
                + Add allow-listed rule
              </Button>
            </div>
          </Card>

          <Card className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-lg text-cloud">Whole-order lot quotas by hub</h2>
              <span className="font-label text-label-sm text-muted tabular-nums">
                Batch MOQ: {campaign.targetCompletes} cartons
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate">
                    <th className="py-2 font-label text-label-sm text-muted">Dispatch Hub</th>
                    <th className="py-2 font-label text-label-sm text-muted text-right">Target Lots</th>
                    <th className="py-2 font-label text-label-sm text-muted text-right">Locked</th>
                    <th className="py-2 font-label text-label-sm text-muted text-right">
                      Remaining
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate font-body text-body-md">
                  {(campaign.audience.quotas[0]?.buckets ?? [
                    { value: 'Bengaluru Hub', target: 80 },
                    { value: 'Mumbai Hub', target: 70 },
                    { value: 'Pune Hub', target: 50 },
                  ]).map((bucket) => (
                    <tr key={bucket.value}>
                      <td className="py-2.5 text-cloud">{bucket.value}</td>
                      <td className="py-2.5 text-cloud text-right tabular-nums">{bucket.target}</td>
                      <td className="py-2.5 text-muted text-right tabular-nums">0</td>
                      <td className="py-2.5 text-accent-red text-right tabular-nums">
                        {bucket.target}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <aside className="lg:col-span-4 rounded-md bg-carbon border border-slate red-edge-top p-gutter-lg flex flex-col gap-gutter-md lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-cloud">Buyer network capacity</h2>
            <Badge tone="neutral">Estimate only</Badge>
          </div>
          <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-muted">Estimated eligible buyers</span>
            <span className="font-headline text-headline-md text-cloud tabular-nums">
              ~{poolEstimate.toLocaleString('en-IN')} buyers
            </span>
            <span className="font-label text-label-sm text-accent-red">
              Feasible for {campaign.targetCompletes} cartons (estimate, not guarantee)
            </span>
          </div>
          <div className="divide-y divide-slate font-body text-body-md">
            <div className="py-2.5 flex justify-between">
              <span className="text-muted">Pre-order window</span>
              <span className="text-cloud">7–14 days</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-muted">Buyer protection reserve</span>
              <span className="text-cloud tabular-nums">
                {formatInrMinor(estimate.incentiveMinor)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-muted">Batch setup fee</span>
              <span className="text-cloud tabular-nums">
                {formatInrMinor(estimate.serviceFeeMinor)}
              </span>
            </div>
          </div>
          <Link
            href={`/workspace/${orgSlug}/campaigns/${campaign.id}/budget`}
            className="w-full inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-3 font-label text-label-lg hover:bg-signal-red"
          >
            Continue to Assets &amp; Escrow
          </Link>
        </aside>
      </main>
    </div>
  );
}
