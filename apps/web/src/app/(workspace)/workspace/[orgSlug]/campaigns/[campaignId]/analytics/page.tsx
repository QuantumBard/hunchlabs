'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Download, RefreshCw } from 'lucide-react';
import { PERMISSIONS } from '@hunchlabs/auth';
import { Badge, Button, Card, StatePanel } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { useWorkspace } from '@/hooks/use-workspace';

const SEGMENT_METRICS = {
  all: { passed: 142, target: 200, pace: '23.7 / day', passRate: '₹69,580', label: 'All hubs (142 lots)' },
  bengaluru: { passed: 58, target: 80, pace: '9.7 / day', passRate: '₹28,420', label: 'Bengaluru Hub (58 lots)' },
  mumbai: { passed: 49, target: 65, pace: '8.2 / day', passRate: '₹24,010', label: 'Mumbai Hub (49 lots)' },
  delhi: { passed: 35, target: 55, pace: '5.8 / day', passRate: '₹17,150', label: 'Delhi NCR Hub (35 lots)' },
} as const;

export default function CampaignAnalyticsPage() {
  const params = useParams<{ orgSlug: string; campaignId: string }>();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const campaignId = params.campaignId;
  const { snapshot, can, notify } = useWorkspace();

  const campaign =
    snapshot.campaigns.find((c) => c.id === campaignId) ?? snapshot.campaigns[0];

  const [segment, setSegment] = useState<keyof typeof SEGMENT_METRICS>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'panel' | 'waitlist'>('all');
  const [variantFilter, setVariantFilter] = useState<string | null>(null);
  const [syncLabel, setSyncLabel] = useState('Refresh');

  if (!campaign) {
    return (
      <WorkspaceShell pageTitle="Batch Capital Analytics">
        <StatePanel
          kind="empty"
          title="No pre-order batch selected"
          description="Select a batch to inspect Assured Batch Capital progress and whole-order dispatch readiness."
          actionLabel="Back to SKUs"
          actionHref={`/workspace/${orgSlug}/projects`}
        />
      </WorkspaceShell>
    );
  }

  const canExport = can(PERMISSIONS.REPORT_EXPORT);
  const seg = SEGMENT_METRICS[segment];
  const pctTarget = ((seg.passed / seg.target) * 100).toFixed(1);

  return (
    <WorkspaceShell
      pageTitle="Batch Capital Analytics"
      headerActions={
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => {
              setSyncLabel('Synced just now');
              notify('Pre-order & Batch Capital telemetry refreshed.');
            }}
          >
            {syncLabel}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!canExport}
            title={!canExport ? 'Requires Owner, Admin, Batch Manager, or Ops Analyst role' : undefined}
            icon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() =>
              notify('Whole-order dispatch CSV manifest queued for export.')
            }
          >
            Export Dispatch CSV
          </Button>
          <Link
            href={`/workspace/${orgSlug}/reports`}
            className="inline-flex items-center rounded-full bg-dark-primary text-dark-on-primary px-4 py-2 font-label text-label-sm hover:bg-signal-red"
          >
            View Batch Ledger
          </Link>
        </div>
      }
    >
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md border-b border-slate pb-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h1 className="font-headline text-title-lg md:text-headline-md text-cloud">
              {campaign.name}
            </h1>
            <Badge tone="success">{campaign.status}</Badge>
          </div>
          <p className="font-body text-body-md text-muted tabular-nums">
            Target MOQ: {campaign.targetCompletes} cartons (₹98,000 Batch Capital) · Channel:{' '}
            {sourceFilter === 'all' ? 'Buyer Network + Direct Pre-orders' : sourceFilter}
          </p>
        </div>
      </section>

      {/* Filter Bar */}
      <Card className="p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            aria-label="Dispatch hub"
            value={segment}
            onChange={(e) => setSegment(e.target.value as keyof typeof SEGMENT_METRICS)}
            className="min-h-[38px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-1.5 font-label text-label-sm"
          >
            <option value="all">All hubs (142 lots)</option>
            <option value="bengaluru">Bengaluru Hub (58 lots)</option>
            <option value="mumbai">Mumbai Hub (49 lots)</option>
            <option value="delhi">Delhi NCR Hub (35 lots)</option>
          </select>
          <select
            aria-label="Buyer channel"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | 'panel' | 'waitlist')}
            className="min-h-[38px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-1.5 font-label text-label-sm"
          >
            <option value="all">All channels (Network + Direct)</option>
            <option value="panel">Buyer Network (118 lots)</option>
            <option value="waitlist">Direct Seller Link (24 lots)</option>
          </select>
        </div>
        <span className="font-label text-label-sm text-muted">
          {variantFilter
            ? `Filtered by ${variantFilter} carton orders`
            : 'Only verified escrow commitments count toward Assured Batch Capital.'}
        </span>
      </Card>

      {/* KPI Bento */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch">
        <div className="lg:col-span-4 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-2 items-center">
          <img
            src="/images/3d_analytics_prism.jpg"
            alt="3D analytics prism"
            className="w-full h-full object-cover min-h-[130px]"
          />
          <div className="p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-muted">Whole-order progress</span>
            <span className="font-headline text-headline-md text-cloud tabular-nums">
              {seg.passed} / {seg.target}
            </span>
            <span className="font-label text-label-sm text-accent-red tabular-nums">
              {pctTarget}% Batch Capital locked
            </span>
          </div>
        </div>

        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          <Card className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-muted">Pre-order velocity</span>
            <span className="font-headline text-headline-md text-cloud tabular-nums">
              {seg.pace}
            </span>
            <span className="font-label text-label-sm text-muted">Est. 2.5 days to 100%</span>
          </Card>
          <Card className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-muted">Escrow locked value</span>
            <span className="font-headline text-headline-md text-cloud tabular-nums">
              {seg.passRate}
            </span>
            <span className="font-label text-label-sm text-muted tabular-nums">
              142 verified cartons
            </span>
          </Card>
          <Card className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-muted">Channel split</span>
            <span className="font-headline text-headline-md text-cloud tabular-nums">83% / 17%</span>
            <span className="font-label text-label-sm text-muted tabular-nums">
              Network (118) · Direct (24)
            </span>
          </Card>
        </div>
      </section>

      {/* Pre-order Funnel */}
      <Card redEdge className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-md text-cloud">
              Pre-order &amp; Batch Capital funnel
            </h2>
            <p className="font-label text-label-sm text-muted">
              Page views represent traffic only; only escrow-locked cartons count toward first-batch
              production.
            </p>
          </div>
          <span className="font-label text-label-sm text-muted tabular-nums">
            {seg.label}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-gutter-sm">
          {[
            { label: '1. Catalog views', val: '1,840', denom: 'Traffic baseline', accent: false },
            { label: '2. Order starts', val: '612', denom: '612 / 1,840 (33.3%)', accent: false },
            { label: '3. Hub eligible', val: '218', denom: '218 / 612 (35.6%)', accent: false },
            { label: '4. Checkout holds', val: '154', denom: '154 / 218 (70.6%)', accent: false },
            { label: '5. Escrow locked', val: String(seg.passed), denom: `${seg.passed} / 154 (92.2%)`, accent: true },
          ].map((stage) => (
            <div
              key={stage.label}
              className={`rounded-sm bg-obsidian border p-gutter-md flex flex-col gap-gutter-xs ${
                stage.accent ? 'border-accent-red/60' : 'border-slate'
              }`}
            >
              <span
                className={`font-label text-label-sm ${
                  stage.accent ? 'text-accent-red' : 'text-muted'
                }`}
              >
                {stage.label}
              </span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">
                {stage.val}
              </span>
              <span className="font-label text-label-sm text-muted tabular-nums">
                {stage.denom}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* Question Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <Card className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-cloud">
              Q1. Pre-order value tier split (INR)
            </h2>
            <span className="font-label text-label-sm text-muted tabular-nums">
              142 lots · Network + Direct
            </span>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <span className="font-headline text-headline-md text-cloud tabular-nums">₹69,580</span>
            <span className="font-label text-label-sm text-muted">Escrow locked value</span>
          </div>
          <div className="flex flex-col gap-gutter-xs font-label text-label-sm">
            {[
              { stars: '₹490', count: '82 (58%)', pct: 58, primary: true },
              { stars: '₹940', count: '42 (30%)', pct: 30, primary: true },
              { stars: '₹2,250', count: '18 (12%)', pct: 12, primary: false },
            ].map((row) => (
              <div key={row.stars} className="flex items-center gap-gutter-sm">
                <span className="w-14 text-muted tabular-nums">{row.stars}</span>
                <div className="flex-1 h-2.5 rounded-full bg-obsidian overflow-hidden">
                  <div
                    className={`h-full ${row.primary ? 'bg-dark-primary' : 'bg-slate'}`}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
                <span className="w-16 text-right text-cloud tabular-nums">{row.count}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-cloud">
              Q2. Whole-order carton format
            </h2>
            <span className="font-label text-label-sm text-muted tabular-nums">
              142 lots · Click to filter
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <button
              type="button"
              onClick={() => setVariantFilter((v) => (v === 'Variant A' ? null : 'Variant A'))}
              className={`text-left rounded-sm bg-obsidian border p-gutter-md flex flex-col gap-gutter-xs ${
                variantFilter === 'Variant A' ? 'border-accent-red' : 'border-accent-red/60'
              }`}
            >
              <span className="font-label text-label-sm text-accent-red">
                Variant A · 10×60g Box
              </span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">
                58% (82 / 142)
              </span>
              <span className="font-label text-label-sm text-muted">Click to filter</span>
            </button>
            <button
              type="button"
              onClick={() => setVariantFilter((v) => (v === 'Variant B' ? null : 'Variant B'))}
              className={`text-left rounded-sm bg-obsidian border p-gutter-md flex flex-col gap-gutter-xs ${
                variantFilter === 'Variant B' ? 'border-accent-red' : 'border-slate'
              }`}
            >
              <span className="font-label text-label-sm text-muted">Variant B · Tasting Case</span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">
                42% (60 / 142)
              </span>
              <span className="font-label text-label-sm text-muted">Click to filter</span>
            </button>
          </div>
          <p className="font-label text-label-sm text-muted">
            Top buyer dispatch note: &quot;Ship all 10×60g cartons in one master case.&quot;
          </p>
        </Card>
      </section>

      {/* Hub breakdown & Quality exclusions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <Card className="lg:col-span-7 flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-cloud">Whole-order dispatch breakdown</h2>
            <span className="font-label text-label-sm text-muted">
              Consolidated master-carton hubs
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md font-body text-body-md">
            <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-muted">Dispatch hub (142 lots)</span>
              <div className="flex justify-between">
                <span className="text-cloud">Bengaluru</span>
                <span className="text-cloud tabular-nums">58 (40.8%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-cloud">Mumbai</span>
                <span className="text-cloud tabular-nums">49 (34.5%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-cloud">Delhi NCR</span>
                <span className="text-cloud tabular-nums">32 (22.5%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Other hubs</span>
                <span className="text-muted tabular-nums">Held (&lt; 5 lots)</span>
              </div>
            </div>

            <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-muted">Order slab (142 lots)</span>
              <div className="flex justify-between">
                <span className="text-cloud">10-pack cartons</span>
                <span className="text-cloud tabular-nums">82 (57.7%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-cloud">20-pack family cases</span>
                <span className="text-cloud tabular-nums">42 (29.6%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-cloud">50-pack pantry lots</span>
                <span className="text-cloud tabular-nums">18 (12.7%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Custom pallets</span>
                <span className="text-muted tabular-nums">Pending (&lt; 5)</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-5 flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-cloud">Escrow &amp; risk exclusions</h2>
            <span className="font-label text-label-sm text-accent-red tabular-nums">
              12 / 154 excluded
            </span>
          </div>
          <div className="divide-y divide-slate font-body text-body-md">
            <div className="py-2 flex justify-between">
              <span className="text-muted">Unverified payment / OTP timeout</span>
              <span className="text-cloud tabular-nums">7</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-muted">Duplicate device / buyer account</span>
              <span className="text-cloud tabular-nums">3</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-muted">Non-serviceable delivery pin code</span>
              <span className="text-cloud tabular-nums">2</span>
            </div>
          </div>
        </Card>
      </section>
    </WorkspaceShell>
  );
}
