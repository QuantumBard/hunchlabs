'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { PERMISSIONS } from '@hunchlabs/auth';
import { Badge, Button, Card, StatePanel } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function ReportsPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug || 'kora-foods-lab';
  const { snapshot, can, notify } = useWorkspace();
  const [selectedReportId, setSelectedReportId] = useState(snapshot.reports[0]?.id ?? '');

  if (!can(PERMISSIONS.REPORT_READ)) {
    return (
      <WorkspaceShell pageTitle="Batch Ledgers">
        <StatePanel
          kind="permission"
          title="Batch ledger access required"
          description="Your current role cannot view Assured Batch Capital and whole-order dispatch ledgers."
          actionLabel="Back to overview"
          actionHref={`/workspace/${orgSlug}`}
        />
      </WorkspaceShell>
    );
  }

  const report =
    snapshot.reports.find((r) => r.id === selectedReportId) ?? snapshot.reports[0];

  if (!report) {
    return (
      <WorkspaceShell pageTitle="Batch Ledgers">
        <StatePanel
          kind="empty"
          title="No batch ledgers generated yet"
          description="Batch ledgers are generated automatically from escrow-locked pre-orders once your batch closes."
          actionLabel="View batches"
          actionHref={`/workspace/${orgSlug}/projects`}
        />
      </WorkspaceShell>
    );
  }

  const canExport = can(PERMISSIONS.REPORT_EXPORT);

  return (
    <WorkspaceShell
      pageTitle="Batch Ledgers"
      headerActions={
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => notify('Copied 7-day read-only batch ledger link.')}
          >
            Create 7-day share link
          </Button>
          <Button
            size="sm"
            disabled={!canExport}
            title={!canExport ? 'Requires Owner, Admin, Batch Manager, or Ops Analyst role' : undefined}
            onClick={() => notify(`Exporting ${report.versionLabel} dispatch manifest (PDF/CSV).`)}
          >
            Export Manifest (PDF / CSV)
          </Button>
        </div>
      }
    >
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md border-b border-slate pb-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-md text-cloud">
              {report.campaignName}
            </h1>
            <Badge tone="neutral">{report.versionLabel}</Badge>
          </div>
          <p className="font-body text-body-md text-muted tabular-nums">
            Confirmed lots: {report.samplePassed} / {report.targetSample} whole-order cartons ·
            Channel: {report.sourceLabel}
          </p>
        </div>

        <div>
          <label htmlFor="report-version-select" className="sr-only">
            Report version history
          </label>
          <select
            id="report-version-select"
            value={report.id}
            onChange={(e) => setSelectedReportId(e.target.value)}
            className="min-h-[40px] rounded-full bg-carbon border border-slate text-cloud px-4 py-2 font-label text-label-sm"
          >
            {snapshot.reports.map((r) => (
              <option key={r.id} value={r.id}>
                {r.versionLabel}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Executive Summary */}
      <Card variant="elevated" redEdge className="p-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-4">
          <img
            src="/images/3d_millet_pouch.jpg"
            alt="3D render of Baked Millet Chips matte kraft pouch"
            className="w-full h-48 lg:h-full object-cover"
          />
        </div>
        <div className="lg:col-span-8 p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-cloud">
              Batch Capital summary &amp; dispatch action
            </h2>
            <div className="flex items-center gap-gutter-xs">
              {(['STOP', 'ITERATE', 'TEST_FURTHER'] as const).map((framing) => (
                <Badge
                  key={framing}
                  tone={report.decisionFraming === framing ? 'primary' : 'neutral'}
                >
                  {framing === 'STOP'
                    ? 'REFUND SHORTFALL'
                    : framing === 'ITERATE'
                      ? 'TOP UP & LOCK'
                      : 'HOLD WINDOW'}
                </Badge>
              ))}
            </div>
          </div>
          <p className="font-body text-body-md text-cloud max-w-prose">{report.summaryText}</p>
          <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-accent-red">
              Recommended next dispatch action
            </span>
            <p className="font-body text-body-md text-muted">{report.nextExperiment}</p>
          </div>
        </div>
      </Card>

      {/* Escrow & Protection Rules */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <Card className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-cloud">
            Batch Capital &amp; whole-order verification
          </h2>
          <p className="font-body text-body-md text-muted">{report.methodologyNote}</p>
          <div className="divide-y divide-slate font-body text-body-md">
            <div className="py-2 flex justify-between">
              <span className="text-muted">Escrow-locked whole-order lots</span>
              <span className="text-cloud tabular-nums">
                {report.samplePassed} / {report.targetSample} cartons
              </span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-muted">Buyer channel</span>
              <span className="text-cloud">{report.sourceLabel}</span>
            </div>
          </div>
        </Card>

        <Card className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-cloud">
            Dispatch &amp; escrow guardrails
          </h2>
          <ul className="list-disc list-inside flex flex-col gap-gutter-xs font-body text-body-md text-muted">
            {report.limitations.map((lim) => (
              <li key={lim}>{lim}</li>
            ))}
          </ul>
        </Card>
      </section>

      {/* Buyer Order Notes */}
      <Card className="flex flex-col gap-gutter-md">
        <h2 className="font-title text-title-md text-cloud">
          Buyer delivery notes &amp; carton requests
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {[
            {
              theme: 'Hub 1 · Consolidated pantry drop (34 orders)',
              quote: '"Deliver all 10×60g cartons in one sealed master case to our Bengaluru office reception."',
              meta: 'Order #PO-104 · Bengaluru Hub',
            },
            {
              theme: 'Hub 2 · Matte kraft gift cartons (28 orders)',
              quote: '"Ensure batch manufacturing date is printed clearly on the outer box for resale."',
              meta: 'Order #PO-062 · Mumbai Hub',
            },
            {
              theme: 'Hub 3 · 20-pack family upgrade (21 orders)',
              quote: '"Prefer the ₹940 20-pack case for whole-order dispatch once first batch closes."',
              meta: 'Order #PO-119 · Delhi NCR Hub',
            },
          ].map((item) => (
            <div
              key={item.theme}
              className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs"
            >
              <span className="font-label text-label-sm text-accent-red">{item.theme}</span>
              <p className="font-body text-body-md text-cloud">{item.quote}</p>
              <span className="font-label text-label-sm text-muted">{item.meta}</span>
            </div>
          ))}
        </div>
      </Card>
    </WorkspaceShell>
  );
}
