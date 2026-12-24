'use client';

import Link from 'next/link';
import { ArrowRight, Boxes, Package, ShieldCheck } from 'lucide-react';
import type { BatchDto, ProductDto, SellerVerificationDto } from '@hunchlabs/contracts';
import { Card, Money, StatusBadge } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { Notice, QueryState, Section } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { sellerCapSentence } from '@/lib/public-data/claims';
import { formatIstDate } from '@/lib/public-data/format';
import type { Paginated } from '@hunchlabs/api-client';

const NEXT_STEP: Record<string, { title: string; body: string; href: string; cta: string }> = {
  NOT_STARTED: {
    title: 'Verify your business',
    body: 'Add your PAN, GST details, addresses and payout account. Verification usually takes 1–2 working days.',
    href: 'onboarding',
    cta: 'Start verification',
  },
  CHANGES_REQUESTED: {
    title: 'Your reviewer asked for changes',
    body: 'Fix the items marked in your verification checklist and submit again.',
    href: 'onboarding',
    cta: 'See what to change',
  },
  SUBMITTED: {
    title: 'Verification submitted',
    body: 'We are reviewing your details. You can keep adding products in the meantime.',
    href: 'products',
    cta: 'Add products',
  },
  IN_REVIEW: {
    title: 'Verification in review',
    body: 'We are reviewing your details. You can keep adding products in the meantime.',
    href: 'products',
    cta: 'Add products',
  },
  VERIFIED: {
    title: 'You are verified',
    body: 'Create a product, then open a batch. Buyers pre-order and you make the batch once the goal is met.',
    href: 'batches',
    cta: 'Open a batch',
  },
};

export default function SellerDashboardPage() {
  const { api, basePath, orgSlug, can } = useSellerOrg();
  const verification = useApiQuery<SellerVerificationDto>(`verification:${orgSlug}`, (signal) => api.sellers.verification({ signal }));
  const batches = useApiQuery<Paginated<BatchDto>>(can('batch:read') ? `batches:${orgSlug}` : null, (signal) =>
    api.batches.batches({ limit: 5 }, { signal }),
  );
  const products = useApiQuery<Paginated<ProductDto>>(can('product:read') ? `products:${orgSlug}` : null, (signal) =>
    api.catalog.products({ limit: 5 }, { signal }),
  );

  return (
    <WorkspaceShell pageTitle="Dashboard">
      <QueryState query={verification} loadingLabel="Loading verification">
        {(data) => {
          const step = NEXT_STEP[data.verificationStatus];
          const passed = data.checklist.filter((item) => item.status === 'PASSED' || item.status === 'NOT_APPLICABLE').length;
          return (
            <Card redEdge className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <ShieldCheck className="h-5 w-5 text-accent-red" aria-hidden="true" />
                  <h2 className="font-title text-title-lg text-cloud">{step?.title ?? 'Verification'}</h2>
                </div>
                <StatusBadge kind="seller" status={data.verificationStatus} />
              </div>
              {step ? <p className="max-w-prose font-body text-body-md text-muted">{step.body}</p> : null}
              {data.sellerVisibleNotes ? <Notice tone="warning">{data.sellerVisibleNotes}</Notice> : null}
              <div className="flex flex-wrap items-center gap-gutter-md font-label text-label-sm text-muted">
                <span>
                  Checklist: {passed} of {data.checklist.length} done
                </span>
                {data.slaDueAt ? <span>Review due by {formatIstDate(data.slaDueAt)}</span> : null}
                <span>{sellerCapSentence(data.capabilities.maxBatchTargetMinor)}</span>
                <span>
                  Live batches allowed: {data.capabilities.maxLiveBatches}
                </span>
              </div>
              {step ? (
                <Link
                  href={`${basePath}/${step.href}`}
                  className="inline-flex w-fit items-center gap-gutter-xs font-label text-label-lg text-accent-red hover:underline"
                >
                  {step.cta} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : null}
            </Card>
          );
        }}
      </QueryState>

      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
        <Section
          title="Batches"
          description="Each batch is made only if pre-orders reach its goal by the cutoff."
          actions={
            <Link href={`${basePath}/batches`} className="font-label text-label-sm text-accent-red hover:underline">
              All batches
            </Link>
          }
        >
          {can('batch:read') ? (
            <QueryState
              query={batches}
              empty={(page) =>
                page.items.length === 0 ? (
                  <p className="font-body text-body-md text-muted">No batches yet. Create a product first, then open a batch for it.</p>
                ) : null
              }
            >
              {(page) => (
                <ul className="flex flex-col divide-y divide-slate">
                  {page.items.map((batch) => (
                    <li key={batch.id} className="flex items-center justify-between gap-gutter-sm py-gutter-sm">
                      <Link href={`${basePath}/batches/${batch.id}`} className="flex items-center gap-gutter-sm hover:text-accent-red">
                        <Boxes className="h-4 w-4 text-muted" aria-hidden="true" />
                        <span className="font-label text-label-lg text-cloud">Batch #{batch.number}</span>
                      </Link>
                      <span className="flex items-center gap-gutter-sm">
                        <Money minor={batch.counters.committedCapitalMinor} paise="never" className="font-label text-label-sm text-muted" />
                        <StatusBadge kind="batch" status={batch.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </QueryState>
          ) : (
            <p className="font-body text-body-md text-muted">Your role doesn&apos;t include batches.</p>
          )}
        </Section>

        <Section
          title="Products"
          description="Products are reviewed once; each new batch reuses them."
          actions={
            <Link href={`${basePath}/products`} className="font-label text-label-sm text-accent-red hover:underline">
              All products
            </Link>
          }
        >
          {can('product:read') ? (
            <QueryState
              query={products}
              empty={(page) =>
                page.items.length === 0 ? (
                  <Link href={`${basePath}/products/new`} className="font-label text-label-lg text-accent-red hover:underline">
                    Add your first product
                  </Link>
                ) : null
              }
            >
              {(page) => (
                <ul className="flex flex-col divide-y divide-slate">
                  {page.items.map((product) => (
                    <li key={product.id} className="flex items-center justify-between gap-gutter-sm py-gutter-sm">
                      <Link href={`${basePath}/products/${product.id}`} className="flex min-w-0 items-center gap-gutter-sm hover:text-accent-red">
                        <Package className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                        <span className="truncate font-label text-label-lg text-cloud">{product.title}</span>
                      </Link>
                      <StatusBadge kind="product" status={product.status} />
                    </li>
                  ))}
                </ul>
              )}
            </QueryState>
          ) : (
            <p className="font-body text-body-md text-muted">Your role doesn&apos;t include products.</p>
          )}
        </Section>
      </div>
    </WorkspaceShell>
  );
}
