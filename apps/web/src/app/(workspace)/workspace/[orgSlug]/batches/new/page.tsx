'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ProductDto, SellerVerificationDto } from '@hunchlabs/contracts';
import type { Paginated } from '@hunchlabs/api-client';
import { Button, Card, Select, StatePanel } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { Notice, QueryState, useAction } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { sellerCapSentence } from '@/lib/public-data/claims';

function NewBatchForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { api, basePath, can, orgSlug } = useSellerOrg();
  const [productId, setProductId] = useState(params.get('productId') ?? '');
  const create = useAction();
  const products = useApiQuery<Paginated<ProductDto>>(`products-approved:${orgSlug}`, (signal) => api.catalog.products({ status: 'APPROVED', limit: 100 }, { signal }));
  const verification = useApiQuery<SellerVerificationDto>(`verification:${orgSlug}`, (signal) => api.sellers.verification({ signal }));

  if (!can('batch:write')) {
    return <StatePanel kind="permission" title="You can't create batches" description="Ask an owner or admin for batch access." />;
  }

  async function onCreate() {
    const result = await create.run(() => api.batches.createBatch(productId, { paymentMode: 'HELD_UPFRONT' }));
    if (result.ok) router.push(`${basePath}/batches/${result.value.id}/edit`);
  }

  return (
    <Card className="flex max-w-2xl flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <h2 className="font-headline text-headline-md text-cloud">Open a batch</h2>
        <p className="font-body text-body-md text-muted">
          Choose an approved product. You set the goal, tiers, delivery and dates next, and the batch goes live only after review and when you publish it.
        </p>
      </div>
      <QueryState query={verification} loadingLabel="Checking your limits">
        {(v) =>
          v.capabilities.canSubmitBatches ? (
            <p className="font-body text-body-md text-cloud">{sellerCapSentence(v.capabilities.maxBatchTargetMinor)}</p>
          ) : (
            <Notice tone="warning">You can prepare a batch now, but you can submit it only after your business is verified.</Notice>
          )
        }
      </QueryState>
      <QueryState
        query={products}
        empty={(page) =>
          page.items.length === 0 ? (
            <StatePanel kind="empty" title="No approved products yet" description="A product must be approved before it can be pre-ordered." actionLabel="Go to products" actionHref={`${basePath}/products`} />
          ) : null
        }
      >
        {(page) => (
          <div className="flex flex-col gap-gutter-md">
            <Select id="nb-product" label="Product" required value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Choose…</option>
              {page.items.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.title}
                </option>
              ))}
            </Select>
            <Notice error={create.error} />
            <div>
              <Button disabled={!productId} loading={create.pending} onClick={() => void onCreate()}>
                Start batch
              </Button>
            </div>
          </div>
        )}
      </QueryState>
    </Card>
  );
}

export default function NewBatchPage() {
  return (
    <WorkspaceShell pageTitle="New batch">
      <Suspense fallback={<StatePanel kind="loading" title="Loading" description="" />}>
        <NewBatchForm />
      </Suspense>
    </WorkspaceShell>
  );
}
