'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { productStatusSchema, type ProductDto, type ProductStatus } from '@hunchlabs/contracts';
import type { Paginated } from '@hunchlabs/api-client';
import { Button, Select, StatePanel, StatusBadge } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { DataTable, QueryState, Section } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { formatIstDate } from '@/lib/public-data/format';

export default function ProductsPage() {
  const { api, basePath, can, orgSlug } = useSellerOrg();
  const [status, setStatus] = useState<ProductStatus | ''>('');
  const [cursor, setCursor] = useState<string | null>(null);
  const products = useApiQuery<Paginated<ProductDto>>(`products:${orgSlug}:${status}:${cursor ?? ''}`, (signal) =>
    api.catalog.products({ limit: 25, ...(status ? { status } : {}), ...(cursor ? { cursor } : {}) }, { signal }),
  );

  const newButton = can('product:write') ? (
    <Link href={`${basePath}/products/new`} className="inline-flex min-h-[40px] items-center gap-gutter-xs rounded-full bg-dark-primary px-gutter-md font-label text-label-lg text-dark-on-primary hover:bg-signal-red">
      <Plus className="h-4 w-4" aria-hidden="true" /> New product
    </Link>
  ) : null;

  if (!can('product:read')) {
    return (
      <WorkspaceShell pageTitle="Products">
        <StatePanel kind="permission" title="No access to products" description="Ask an owner or admin for product access." />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell pageTitle="Products" headerActions={newButton}>
      <Section
        title="Products"
        description="Each product is reviewed once. Every batch you open reuses its approved details."
        actions={
          <Select id="product-status" label="Status" value={status} onChange={(e) => { setStatus(e.target.value as ProductStatus | ''); setCursor(null); }} className="min-w-[180px]">
            <option value="">All</option>
            {productStatusSchema.options.map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, ' ').toLowerCase()}
              </option>
            ))}
          </Select>
        }
      >
        <QueryState
          query={products}
          empty={(page) =>
            page.items.length === 0 && !cursor ? (
              <StatePanel kind="empty" title="No products yet" description="Add your first product: name, variants, photos and the details your category needs." actionLabel={can('product:write') ? 'New product' : undefined} actionHref={can('product:write') ? `${basePath}/products/new` : undefined} />
            ) : null
          }
        >
          {(page) => (
            <div className="flex flex-col gap-gutter-md">
              <DataTable
                caption="Products"
                columns={['Product', 'Brand', 'Status', 'Updated']}
                rows={page.items.map((product) => ({
                  key: product.id,
                  cells: [
                    <Link key="t" href={`${basePath}/products/${product.id}`} className="font-label text-label-lg text-cloud hover:text-accent-red">
                      {product.title}
                    </Link>,
                    product.brandName,
                    <StatusBadge key="s" kind="product" status={product.status} />,
                    formatIstDate(product.updatedAt),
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
