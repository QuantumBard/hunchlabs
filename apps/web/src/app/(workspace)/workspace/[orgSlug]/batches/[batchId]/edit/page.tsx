'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { BatchDetailDto, CategoryComplianceSchemaResponse, CategoryDto, ProductDetailDto, SellerProfileDto, SellerVerificationDto } from '@hunchlabs/contracts';
import { StatePanel, StatusBadge } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { BatchWizard } from '@/components/seller/batches/batch-wizard';
import { QueryState } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';

export default function EditBatchPage() {
  const { batchId } = useParams<{ batchId: string }>();
  const { api, basePath, orgSlug } = useSellerOrg();
  const batch = useApiQuery<BatchDetailDto>(`batch:${orgSlug}:${batchId}`, (signal) => api.batches.batch(batchId, { signal }));
  const productId = batch.data?.productId ?? null;
  const product = useApiQuery<ProductDetailDto>(productId ? `product:${orgSlug}:${productId}` : null, (signal) => api.catalog.product(productId!, { signal }));
  const verification = useApiQuery<SellerVerificationDto>(`verification:${orgSlug}`, (signal) => api.sellers.verification({ signal }));
  const profile = useApiQuery<SellerProfileDto>(`seller-profile:${orgSlug}`, (signal) => api.sellers.profile({ signal }));
  const categories = useApiQuery<CategoryDto[]>('categories', (signal) => api.catalog.categories({ signal }));
  const category = categories.data?.find((item) => item.id === product.data?.categoryId) ?? null;
  const schema = useApiQuery<CategoryComplianceSchemaResponse>(category ? `compliance-schema:${category.slug}` : null, (signal) => api.catalog.complianceSchema(category!.slug, { signal }));
  const ready = batch.data && product.data && verification.data && (schema.data || schema.error || (categories.data && !category));

  return (
    <WorkspaceShell pageTitle={batch.data ? `Batch #${batch.data.number}` : 'Batch'}>
      <QueryState query={batch} loadingLabel="Loading batch">
        {(data) => (
          <div className="flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Link href={`${basePath}/batches/${data.id}`} className="font-label text-label-sm text-muted hover:text-cloud">
                ← Batch overview
              </Link>
              <StatusBadge kind="batch" status={data.status} />
              {product.data ? <span className="font-label text-label-sm text-muted">{product.data.title}</span> : null}
            </div>
            {ready && product.data && verification.data ? (
              <BatchWizard
                key={data.id}
                batch={data}
                product={product.data}
                verification={verification.data}
                profile={profile.data ?? null}
                returnPolicyCodes={schema.data?.returnPolicyCodes ?? []}
                onBatchChanged={batch.reload}
              />
            ) : product.error || verification.error ? (
              <StatePanel kind="error" title="We couldn't load everything for this batch" description="Reload the page to try again." />
            ) : (
              <StatePanel kind="loading" title="Loading product and limits" description="" />
            )}
          </div>
        )}
      </QueryState>
    </WorkspaceShell>
  );
}
