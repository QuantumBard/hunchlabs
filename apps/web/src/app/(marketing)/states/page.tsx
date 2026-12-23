'use client';

import Link from 'next/link';
import { Card, StatePanel } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';
import { useWorkspace } from '@/hooks/use-workspace';

export default function SystemStatesPage() {
  const { notify } = useWorkspace();

  return (
    <MarketingShell>
      <div className="max-w-[1280px] mx-auto px-gutter-md md:px-gutter-xl py-section-sm flex flex-col gap-gutter-xl">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-slate pb-gutter-lg">
          <div>
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              System States
            </span>
            <h1 className="font-headline text-title-lg md:text-headline-lg text-cloud">
              Empty, loading, error, offline &amp; permission states
            </h1>
          </div>
          <Link
            href="/workspace"
            className="rounded-full border border-slate bg-carbon px-4 py-2 font-label text-label-sm text-cloud hover:border-muted"
          >
            Back to workspace
          </Link>
        </div>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-cloud">Empty states</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <Card variant="elevated" className="p-0 overflow-hidden flex flex-col">
              <img
                src="/images/3d_validation_cube.jpg"
                alt="3D batch protection cube"
                className="w-full h-32 object-cover"
              />
              <div className="p-gutter-lg flex flex-col items-start gap-gutter-sm">
                <h3 className="font-title text-title-md text-cloud">No product SKUs yet</h3>
                <p className="font-body text-body-md text-muted">
                  Organise your pre-order values, first-batch MOQs, and Batch Capital targets under
                  a product SKU.
                </p>
                <Link
                  href="/workspace/kora-foods-lab/projects"
                  className="rounded-full bg-dark-primary text-dark-on-primary px-4 py-2 font-label text-label-sm"
                >
                  Create product SKU
                </Link>
              </div>
            </Card>

            <StatePanel
              kind="empty"
              title="No pre-order batches live"
              description="Buyer pre-orders open once your batch pricing passes underwriting and Batch Capital checks."
              actionLabel="Set up batch"
              actionHref="/workspace/kora-foods-lab/campaigns/new"
            />
            <StatePanel
              kind="empty"
              title="No escrow activity yet"
              description="GST invoices and Batch Capital escrow entries appear here after your first batch setup."
              actionLabel="View billing"
              actionHref="/workspace/kora-foods-lab/billing"
            />
          </div>
        </section>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-cloud">Loading skeletons</h2>
          <StatePanel
            kind="loading"
            title="Loading seller batch cards"
            description="Fetching latest Batch Capital data"
          />
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
          <StatePanel
            kind="error"
            title="Buyer network estimate unavailable"
            description="The Batch Capital estimator timed out. Your dispatch zone rules are saved; please retry."
            requestId="req_8f92a1c4"
            actionLabel="Retry"
            onAction={() => notify('Retrying batch feasibility check...')}
          />
          <StatePanel
            kind="permission"
            title="Owner or Admin role required"
            description="Your current role (Analyst) cannot release batch escrow or export buyer dispatch manifests."
            actionLabel="Request access from Owner"
            onAction={() => notify('Permission request logged.')}
          />
          <StatePanel
            kind="offline"
            title="Offline — pre-order draft preserved"
            description="Connection lost. Your unsent pre-order configuration is stored locally and will sync automatically when online."
          />
          <StatePanel
            kind="maintenance"
            title="Scheduled maintenance window"
            description="Dispatch manifest exports will pause for 15 minutes on Sunday, 02:00–02:15 IST. Live pre-orders remain unaffected."
          />
        </section>
      </div>
    </MarketingShell>
  );
}
