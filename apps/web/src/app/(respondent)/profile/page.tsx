'use client';

import { useRouter } from 'next/navigation';
import { Badge, Button, Card } from '@hunchlabs/ui';
import { RespondentShell } from '@/components/respondent-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function RespondentProfilePage() {
  const router = useRouter();
  const { snapshot, withdrawConsent, switchAccountType } = useWorkspace();
  const hasSellerAccount = Boolean(snapshot.session.hasSellerAccount);

  return (
    <RespondentShell>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-md text-cloud">
          Buyer profile &amp; pre-order ledger
        </h1>
        <p className="font-body text-body-md text-muted">
          Dispatch hub and delivery preferences only. Contact details stay protected until the
          seller&apos;s batch reaches 100% Assured Batch Capital.
        </p>
      </div>

      <Card className="flex flex-col gap-gutter-sm">
        <h2 className="font-title text-title-md text-cloud">Default dispatch profile</h2>
        <div className="divide-y divide-slate font-body text-body-md">
          <div className="py-2 flex justify-between">
            <span className="text-muted">Dispatch hub</span>
            <span className="text-cloud">Bengaluru, Karnataka</span>
          </div>
          <div className="py-2 flex justify-between">
            <span className="text-muted">Buyer tier</span>
            <span className="text-cloud">Early-Batch Supporter</span>
          </div>
          <div className="py-2 flex justify-between">
            <span className="text-muted">Preferred languages</span>
            <span className="text-cloud">English, Hindi</span>
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-md text-cloud">
            {hasSellerAccount ? 'Seller workspace access' : 'Start selling your first batch'}
          </h2>
          <Badge tone={hasSellerAccount ? 'success' : 'neutral'}>
            {hasSellerAccount ? 'Buyer + Seller enabled' : 'Buyer account'}
          </Badge>
        </div>
        <p className="font-body text-body-md text-muted">
          {hasSellerAccount
            ? 'Your account can switch between placing Buyer pre-orders and managing Seller batches.'
            : 'Ready to launch your own product? Upgrade this Buyer account to set pre-order values and lock Assured Batch Capital.'}
        </p>
        {hasSellerAccount ? (
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={() => {
              switchAccountType('SELLER');
              router.push('/workspace');
            }}
          >
            Switch to Seller workspace →
          </Button>
        ) : (
          <Button
            size="sm"
            className="self-start"
            onClick={() => router.push('/onboarding?from=buyer')}
          >
            Upgrade Buyer account to Seller →
          </Button>
        )}
      </Card>

      <Card className="flex flex-col gap-gutter-md">
        <h2 className="font-title text-title-md text-cloud">Append-only pre-order commitments</h2>
        <div className="flex flex-col gap-gutter-sm">
          {snapshot.respondentParticipations.map((part) => (
            <div
              key={part.id}
              className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs"
            >
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-title text-title-md text-cloud">{part.studyTitle}</span>
                <Badge tone={part.consentWithdrawn ? 'error' : 'success'}>
                  {part.consentWithdrawn ? 'Refund requested' : 'Escrow active'}
                </Badge>
              </div>
              <span className="font-label text-label-sm text-muted">
                Locked: {part.consentCapturedAt?.slice(0, 10) ?? '2026-12-14'}
              </span>
              {!part.consentWithdrawn ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="self-start mt-gutter-xs"
                  onClick={() => withdrawConsent(part.id)}
                >
                  Request pre-order refund
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      </Card>
    </RespondentShell>
  );
}
