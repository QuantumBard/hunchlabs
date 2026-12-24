'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { BatchDetailDto, BatchStatus, ProductDetailDto } from '@hunchlabs/contracts';
import { Money, StatusBadge } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { AdvancePanel } from '@/components/seller/batches/status/advance-panel';
import { DispatchPanel } from '@/components/seller/batches/status/dispatch-panel';
import { LifecycleActions } from '@/components/seller/batches/status/lifecycle-actions';
import { PreordersPanel } from '@/components/seller/batches/status/preorders-panel';
import { ProgressPanel } from '@/components/seller/batches/status/progress-panel';
import { UpdatesPanel } from '@/components/seller/batches/status/updates-panel';
import { ModerationFeedback } from '@/components/seller/products/submit-section';
import { Facts, Notice, QueryState, Section } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { formatCutoff, formatIstDate, formatIstDateRange } from '@/lib/public-data/format';

const PRE_LIVE: ReadonlySet<BatchStatus> = new Set(['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED']);
const PUBLIC: ReadonlySet<BatchStatus> = new Set(['SCHEDULED', 'LIVE', 'PAUSED', 'CLOSING', 'COLLECTING', 'FUNDED', 'IN_PRODUCTION', 'DISPATCHING', 'DISPATCHED', 'DELIVERED', 'SETTLED']);

const STATUS_NOTE: Partial<Record<BatchStatus, string>> = {
  IN_REVIEW: 'We are reviewing the terms. This usually takes up to 2 working days.',
  APPROVED: 'Approved. Publish when you are ready; pre-orders open on the opening date.',
  SCHEDULED: 'Published. Pre-orders open on the opening date.',
  CLOSING: 'Pre-orders close soon. Buyers have been told.',
  COLLECTING: 'Pre-orders have closed and payments are being confirmed.',
  FUNDED: 'Goal met. Start production and tell buyers when you do.',
  FAILED: 'The goal was not met by the cutoff. Every buyer is being refunded in full.',
  CANCELLED: 'This batch was cancelled. Every paid buyer is being refunded in full.',
  REFUNDING: 'Refunds are in progress.',
};

/** Batch status page (Plan 02 §12): lifecycle, progress, buyers, updates, dispatch and advance. */
export default function BatchStatusPage() {
  const { batchId } = useParams<{ batchId: string }>();
  const { api, basePath, orgSlug } = useSellerOrg();
  const batch = useApiQuery<BatchDetailDto>(`batch:${orgSlug}:${batchId}`, (signal) => api.batches.batch(batchId, { signal }));
  const productId = batch.data?.productId ?? null;
  const product = useApiQuery<ProductDetailDto>(productId ? `product:${orgSlug}:${productId}` : null, (signal) => api.catalog.product(productId!, { signal }));

  return (
    <WorkspaceShell pageTitle={batch.data ? `Batch #${batch.data.number}` : 'Batch'}>
      <QueryState query={batch} loadingLabel="Loading batch">
        {(data) => {
          const terms = data.terms ?? data.draftTerms;
          return (
            <div className="flex flex-col gap-gutter-lg">
              <div className="flex flex-wrap items-center justify-between gap-gutter-md">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <Link href={`${basePath}/batches`} className="font-label text-label-sm text-muted hover:text-cloud">
                    ← Batches
                  </Link>
                  <StatusBadge kind="batch" status={data.status} />
                  {product.data ? <span className="font-label text-label-lg text-cloud">{product.data.title}</span> : null}
                  {data.riskHold ? <span className="font-label text-label-sm text-accent-red">On hold for review</span> : null}
                </div>
                <LifecycleActions batch={data} onChanged={batch.reload} />
              </div>
              {STATUS_NOTE[data.status] ? <Notice tone="info">{STATUS_NOTE[data.status]}</Notice> : null}
              {data.cancelReason ? <Notice tone="warning">Reason: {data.cancelReason}</Notice> : null}
              <ModerationFeedback subject="batch" status={data.status} />

              <Section
                title="Terms"
                description={terms ? `Version ${terms.label}` : undefined}
                actions={
                  PUBLIC.has(data.status) ? (
                    <Link href={`/b/${data.publicCode}`} target="_blank" className="font-label text-label-sm text-accent-red hover:underline">
                      View public page
                    </Link>
                  ) : null
                }
              >
                {terms ? (
                  <Facts
                    items={[
                      { label: 'Batch goal', value: <Money minor={terms.targetCapitalMinor} paise="never" /> },
                      { label: 'Units', value: `${terms.moqUnits.toLocaleString('en-IN')} minimum · ${terms.maxUnits.toLocaleString('en-IN')} maximum` },
                      { label: 'Opens', value: formatIstDate(terms.opensAt) },
                      { label: 'Cutoff', value: formatCutoff(data.closeAt ?? terms.cutoffAt) },
                      { label: 'Ships', value: formatIstDateRange(terms.estDispatchFrom, terms.estDispatchBy) },
                      { label: 'Refund if not shipped by', value: formatIstDate(terms.dispatchDeadlineAt) },
                      { label: 'Tiers', value: terms.tiers.map((tier) => tier.label).join(', ') || '—' },
                      { label: 'Share code', value: data.publicCode },
                    ]}
                  />
                ) : (
                  <p className="font-body text-body-md text-muted">No terms yet.</p>
                )}
              </Section>

              {!PRE_LIVE.has(data.status) ? <ProgressPanel batch={data} /> : null}
              {!PRE_LIVE.has(data.status) ? <PreordersPanel batchId={data.id} /> : null}
              <AdvancePanel batch={data} />
              <DispatchPanel batch={data} onChanged={batch.reload} />
              {!PRE_LIVE.has(data.status) ? <UpdatesPanel batch={data} onChanged={batch.reload} /> : null}
            </div>
          );
        }}
      </QueryState>
    </WorkspaceShell>
  );
}
