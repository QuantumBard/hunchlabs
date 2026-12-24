'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { batchStatusSchema, type BatchDto, type BatchStatus, type ProductDto } from '@hunchlabs/contracts';
import type { Paginated } from '@hunchlabs/api-client';
import { Button, Money, Select, StatePanel, StatusBadge } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { DataTable, QueryState, Section } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { formatIstDate } from '@/lib/public-data/format';

export default function BatchesPage() {
  const { api, basePath, can, orgSlug } = useSellerOrg();
  const [status, setStatus] = useState<BatchStatus | ''>('');
  const [cursor, setCursor] = useState<string | null>(null);
  const batches = useApiQuery<Paginated<BatchDto>>(can('batch:read') ? `batches:${orgSlug}:${status}:${cursor ?? ''}` : null, (signal) =>
    api.batches.batches({ limit: 25, ...(status ? { status } : {}), ...(cursor ? { cursor } : {}) }, { signal }),
  );
  const products = useApiQuery<Paginated<ProductDto>>(can('product:read') ? `products-all:${orgSlug}` : null, (signal) => api.catalog.products({ limit: 100 }, { signal }));
  const productTitle = (id: string) => products.data?.items.find((product) => product.id === id)?.title ?? 'Product';

  if (!can('batch:read')) {
    return (
      <WorkspaceShell pageTitle="Batches">
        <StatePanel kind="permission" title="No access to batches" description="Ask an owner or admin for batch access." />
      </WorkspaceShell>
    );
  }

  const newLink = can('batch:write') ? (
    <Link href={`${basePath}/batches/new`} className="inline-flex min-h-[40px] items-center gap-gutter-xs rounded-full bg-dark-primary px-gutter-md font-label text-label-lg text-dark-on-primary hover:bg-signal-red">
      <Plus className="h-4 w-4" aria-hidden="true" /> New batch
    </Link>
  ) : null;

  return (
    <WorkspaceShell pageTitle="Batches" headerActions={newLink}>
      <Section
        title="Batches"
        description="A batch is made only if pre-orders reach its goal by the cutoff. Otherwise every buyer is refunded."
        actions={
          <Select id="batch-status" label="Status" value={status} onChange={(e) => { setStatus(e.target.value as BatchStatus | ''); setCursor(null); }} className="min-w-[180px]">
            <option value="">All</option>
            {batchStatusSchema.options.map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, ' ').toLowerCase()}
              </option>
            ))}
          </Select>
        }
      >
        <QueryState
          query={batches}
          empty={(page) =>
            page.items.length === 0 && !cursor ? (
              <StatePanel kind="empty" title="No batches yet" description="Open a batch for an approved product to start taking pre-orders." actionLabel={can('batch:write') ? 'New batch' : undefined} actionHref={can('batch:write') ? `${basePath}/batches/new` : undefined} />
            ) : null
          }
        >
          {(page) => (
            <div className="flex flex-col gap-gutter-md">
              <DataTable
                caption="Batches"
                columns={['Batch', 'Product', 'Status', 'Pre-ordered', 'Buyers', 'Closes']}
                rows={page.items.map((batch) => ({
                  key: batch.id,
                  cells: [
                    <Link key="b" href={`${basePath}/batches/${batch.id}`} className="font-label text-label-lg text-cloud hover:text-accent-red">
                      #{batch.number}
                    </Link>,
                    productTitle(batch.productId),
                    <StatusBadge key="s" kind="batch" status={batch.status} />,
                    <Money key="m" minor={batch.counters.committedCapitalMinor} paise="never" />,
                    batch.counters.confirmedPreorderCount,
                    batch.closeAt ? formatIstDate(batch.closeAt) : '—',
                  ],
                }))}
              />
              <div className="flex gap-gutter-sm">
                {cursor ? (
                  <Button size="sm" variant="ghost" onClick={() => setCursor(null)}>
                    First page
                  </Button>
                ) : null}
                {page.page.hasMore && page.page.nextCursor ? (
                  <Button size="sm" variant="secondary" onClick={() => setCursor(page.page.nextCursor)}>
                    Next page
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </QueryState>
      </Section>
    </WorkspaceShell>
  );
}
