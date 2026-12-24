'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, StatePanel, ToastBanner } from '@hunchlabs/ui';

/** Internal state library (noindex). Local toast only, no workspace context. */
export function StateLibrary() {
  const [toast, setToast] = useState<string | null>(null);
  const notify = (message: string) => setToast(message);

  return (
    <>
      <div className="max-w-[1280px] mx-auto px-gutter-md md:px-gutter-xl py-section-sm flex flex-col gap-gutter-xl">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-slate pb-gutter-lg">
          <div>
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">System states</span>
            <h1 className="font-headline text-title-lg md:text-headline-lg text-cloud">
              Empty, loading, error, offline &amp; permission states
            </h1>
          </div>
          <Link
            href="/design-system"
            className="rounded-full border border-slate bg-carbon px-4 py-2 font-label text-label-sm text-cloud hover:border-muted"
          >
            Design system
          </Link>
        </div>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-cloud">Empty states</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <Card variant="elevated" className="flex flex-col items-start gap-gutter-sm">
              <h3 className="font-title text-title-md text-cloud">No products yet</h3>
              <p className="font-body text-body-md text-muted">
                Add a product to set its batch goal, pack tiers and ships-by dates.
              </p>
              <Link
                href="/workspace"
                className="rounded-full bg-dark-primary text-dark-on-primary px-4 py-2 font-label text-label-sm"
              >
                Add a product
              </Link>
            </Card>
            <StatePanel
              kind="empty"
              title="No batches live"
              description="Buyers can pre-order once HunchLabs has reviewed your batch."
              actionLabel="Set up a batch"
              actionHref="/workspace"
            />
            <StatePanel
              kind="empty"
              title="No payouts yet"
              description="Payouts and invoices appear here once a batch meets its goal."
              actionLabel="Open workspace"
              actionHref="/workspace"
            />
          </div>
        </section>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-cloud">Loading skeletons</h2>
          <StatePanel kind="loading" title="Loading batch cards" description="Fetching the latest progress" />
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <StatePanel
            kind="error"
            title="Progress unavailable"
            description="We couldn't load the latest progress. Your batch settings are saved; please retry."
            requestId="req_8f92a1c4"
            actionLabel="Retry"
            onAction={() => notify('Retrying...')}
          />
          <StatePanel
            kind="permission"
            title="Owner or Admin role required"
            description="Your current role (Operations) can't approve payouts or export buyer addresses."
            actionLabel="Request access from the Owner"
            onAction={() => notify('Permission request logged.')}
          />
          <StatePanel
            kind="offline"
            title="Offline: draft preserved"
            description="Connection lost. Your unsaved batch draft is stored on this device and will sync when you're back online."
          />
          <StatePanel
            kind="maintenance"
            title="Scheduled maintenance window"
            description="Dispatch list exports pause for 15 minutes on Sunday, 02:00–02:15 IST. Live pre-orders are not affected."
          />
        </section>
      </div>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
