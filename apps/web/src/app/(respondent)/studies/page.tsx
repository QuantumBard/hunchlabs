'use client';

import Link from 'next/link';
import { Clock, ShieldCheck } from 'lucide-react';
import { Badge, Card, StatePanel, formatInrMinor } from '@hunchlabs/ui';
import { RespondentShell } from '@/components/respondent-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function RespondentStudiesPage() {
  const { snapshot } = useWorkspace();

  return (
    <RespondentShell>
      <div className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
          Whole-order pre-order batches
        </span>
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-md text-cloud">
          Open first-batch pre-orders
        </h1>
        <p className="font-body text-body-md text-muted">
          Review pre-order value, dispatch hub eligibility, and Assured Batch Capital protection
          before reserving your whole-order lot.
        </p>
      </div>

      {snapshot.respondentStudies.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No pre-order batches open right now"
          description="Check back soon or open a direct pre-order link from a participating seller."
        />
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {snapshot.respondentStudies.map((study) => (
            <Card key={study.id} variant="elevated" redEdge className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                <Badge tone={study.status === 'COMPLETED' ? 'success' : 'primary'}>
                  {study.status === 'COMPLETED'
                    ? 'Reserved'
                    : study.recruitmentSource === 'BYOA'
                      ? 'Direct Seller Batch'
                      : 'Verified Batch'}
                </Badge>
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-muted tabular-nums">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  ~{study.estimatedMinutes} min checkout
                </span>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-title text-title-lg text-cloud">{study.title}</h2>
                <p className="font-body text-body-md text-muted">{study.topic}</p>
                <span className="font-label text-label-sm text-muted">
                  Seller: {study.sponsorName}
                </span>
              </div>

              <div className="rounded-sm bg-obsidian border border-slate p-gutter-sm flex items-center justify-between">
                <span className="font-label text-label-sm text-muted">Early-batch buyer credit</span>
                <span className="font-title text-title-md text-cloud tabular-nums">
                  {study.incentiveMinor > 0
                    ? `${formatInrMinor(study.incentiveMinor)} UPI cashback`
                    : 'Direct Batch Pricing'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-muted">
                  <ShieldCheck className="w-4 h-4 text-accent-red" aria-hidden="true" />
                  Escrow protection v1.0
                </span>
                {study.status === 'COMPLETED' ? (
                  <Link
                    href="/rewards"
                    className="rounded-full border border-slate bg-obsidian px-4 py-2 font-label text-label-sm text-cloud"
                  >
                    View pre-order receipt
                  </Link>
                ) : (
                  <Link
                    href={`/studies/${study.id}`}
                    className="rounded-full bg-dark-primary text-dark-on-primary px-5 py-2.5 font-label text-label-lg hover:bg-signal-red"
                  >
                    Review &amp; reserve
                  </Link>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </RespondentShell>
  );
}
