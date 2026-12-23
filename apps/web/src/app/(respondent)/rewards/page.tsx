'use client';

import Link from 'next/link';
import { Badge, Card, StatePanel, formatInrMinor } from '@hunchlabs/ui';
import { RespondentShell } from '@/components/respondent-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function RespondentRewardsPage() {
  const { snapshot } = useWorkspace();

  return (
    <RespondentShell>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-md text-cloud">
          Escrow &amp; whole-order dispatch status
        </h1>
        <p className="font-body text-body-md text-muted">
          Track batch funding milestones, escrow protection, and UPI cashback or refund status.
        </p>
      </div>

      {snapshot.respondentParticipations.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No pre-orders reserved yet"
          description="Reserve a unit in an open first-batch pre-order to track escrow and dispatch status."
          actionLabel="Browse pre-orders"
          actionHref="/studies"
        />
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {snapshot.respondentParticipations.map((part) => (
            <Card key={part.id} className="flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                <span className="font-title text-title-md text-cloud">{part.studyTitle}</span>
                <Badge tone={part.incentiveStatus === 'PAID' ? 'success' : 'warning'}>
                  {part.incentiveStatus}
                </Badge>
              </div>
              <div className="flex justify-between font-body text-body-md">
                <span className="text-muted">Receipt: {part.receiptId ?? 'Pending'}</span>
                <span className="text-cloud tabular-nums">
                  {part.incentiveMinor > 0
                    ? `${formatInrMinor(part.incentiveMinor)} UPI rebate`
                    : 'Direct Batch Price'}
                </span>
              </div>
              <span className="font-label text-label-sm text-muted">
                Order status: {part.status} · Need help?{' '}
                <Link href="/faq#contact-form-section" className="text-accent-red underline">
                  Contact support
                </Link>
              </span>
            </Card>
          ))}
        </div>
      )}
    </RespondentShell>
  );
}
