'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Badge, Button, Card, CheckboxField, StatePanel, formatInrMinor } from '@hunchlabs/ui';
import { RespondentShell } from '@/components/respondent-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function StudyConsentBriefPage() {
  const params = useParams<{ studyId: string }>();
  const router = useRouter();
  const { snapshot } = useWorkspace();

  const study = snapshot.respondentStudies.find((s) => s.id === params.studyId);
  const [consented, setConsented] = useState(false);

  if (!study) {
    return (
      <RespondentShell>
        <StatePanel
          kind="empty"
          title="Pre-order batch not found"
          description="This batch pre-order link may have closed or reached full capacity."
          actionLabel="View open batches"
          actionHref="/studies"
        />
      </RespondentShell>
    );
  }

  return (
    <RespondentShell>
      <Link href="/studies" className="font-label text-label-sm text-accent-red hover:text-cloud">
        ← All pre-order batches
      </Link>

      <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <Badge tone="primary">
            {study.recruitmentSource === 'BYOA' ? 'Direct Seller Batch' : 'Escrow-Protected Batch'}
          </Badge>
          <span className="font-label text-label-sm text-muted tabular-nums">
            ~{study.estimatedMinutes} min setup
          </span>
        </div>

        <h1 className="font-headline text-headline-md text-cloud">{study.title}</h1>
        <p className="font-body text-body-md text-muted">{study.topic}</p>

        <div className="divide-y divide-slate font-body text-body-md">
          <div className="py-2.5 flex justify-between gap-gutter-md">
            <span className="text-muted">Seller</span>
            <span className="text-cloud text-right">{study.sponsorName}</span>
          </div>
          <div className="py-2.5 flex justify-between gap-gutter-md">
            <span className="text-muted">Dispatch hubs</span>
            <span className="text-cloud text-right">{study.eligibilitySummary}</span>
          </div>
          <div className="py-2.5 flex justify-between gap-gutter-md">
            <span className="text-muted">Early-batch benefit</span>
            <span className="text-cloud tabular-nums text-right">
              {study.incentiveMinor > 0
                ? `${formatInrMinor(study.incentiveMinor)} UPI dispatch rebate`
                : 'Direct batch pricing'}
            </span>
          </div>
        </div>

        <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-accent-red">
            Escrow &amp; whole-order protection ({study.consentNoticeVersion})
          </span>
          <p className="font-body text-body-md text-muted">{study.waitlistDisclosure}</p>
        </div>

        <CheckboxField
          id="study-consent-check"
          checked={consented}
          onChange={(e) => setConsented(e.target.checked)}
          label="I understand the pre-order value, Assured Batch Capital trigger, and whole-order dispatch & refund terms."
        />

        <Button
          disabled={!consented}
          title={!consented ? 'Please accept the batch escrow terms to continue' : undefined}
          onClick={() => {
            if (snapshot.session.authenticated && !snapshot.session.onboardingCompleted) {
              router.push(`/onboarding?intent=buyer&redirect=/participate/${study.id}`);
              return;
            }
            router.push(`/participate/${study.id}`);
          }}
          className="w-full"
        >
          Start pre-order
        </Button>
      </Card>
    </RespondentShell>
  );
}
