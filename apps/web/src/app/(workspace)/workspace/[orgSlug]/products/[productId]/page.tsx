'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { CategoryComplianceSchemaResponse, CategoryDto, ProductDetailDto } from '@hunchlabs/contracts';
import { StatePanel, StatusBadge, Tabs } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { ComplianceSection } from '@/components/seller/products/compliance-section';
import { MediaSection } from '@/components/seller/products/media-section';
import { ProductDetailsForm } from '@/components/seller/products/product-details-form';
import { ModerationFeedback, SubmitSection, productReadiness } from '@/components/seller/products/submit-section';
import { VariantsSection } from '@/components/seller/products/variants-section';
import { Notice, QueryState, Section } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';

type TabId = 'details' | 'variants' | 'media' | 'compliance' | 'submit';

/** Product editor (Plan 02 §4): details, variants, media, category compliance, submit and feedback. */
export default function ProductEditorPage() {
  const { productId } = useParams<{ productId: string }>();
  const { api, basePath, can, orgSlug } = useSellerOrg();
  const [tab, setTab] = useState<TabId>('details');
  const product = useApiQuery<ProductDetailDto>(`product:${orgSlug}:${productId}`, (signal) => api.catalog.product(productId, { signal }));
  const categories = useApiQuery<CategoryDto[]>('categories', (signal) => api.catalog.categories({ signal }));
  const category = categories.data?.find((item) => item.id === product.data?.categoryId) ?? null;
  const schema = useApiQuery<CategoryComplianceSchemaResponse>(category ? `compliance-schema:${category.slug}` : null, (signal) =>
    api.catalog.complianceSchema(category!.slug, { signal }),
  );

  return (
    <WorkspaceShell pageTitle={product.data?.title ?? 'Product'}>
      <QueryState query={product} loadingLabel="Loading product">
        {(data) => {
          const editable = can('product:write') && data.status !== 'IN_REVIEW' && data.status !== 'ARCHIVED' && data.status !== 'REJECTED';
          const readiness = productReadiness(data, schema.data ?? null);
          const remaining = readiness.filter((item) => !item.done).length;
          const onSaved = (next: ProductDetailDto) => product.setData(next);
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <Link href={`${basePath}/products`} className="font-label text-label-sm text-muted hover:text-cloud">
                    ← Products
                  </Link>
                  <StatusBadge kind="product" status={data.status} />
                  {data.currentRevision > data.approvedRevision && data.approvedRevision > 0 ? (
                    <span className="font-label text-label-sm text-muted">Unreviewed changes (revision {data.currentRevision})</span>
                  ) : null}
                  {category ? <span className="font-label text-label-sm text-muted">{category.name}</span> : null}
                </div>
                {data.status === 'APPROVED' && can('batch:write') ? (
                  <Link href={`${basePath}/batches/new?productId=${data.id}`} className="inline-flex min-h-[40px] items-center rounded-full bg-dark-primary px-gutter-md font-label text-label-lg text-dark-on-primary hover:bg-signal-red">
                    Open a batch
                  </Link>
                ) : null}
              </div>
              <ModerationFeedback subject="product" status={data.status} />
              <Tabs
                ariaLabel="Product sections"
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'details', label: 'Details' },
                  { id: 'variants', label: 'Variants', count: data.variants.length },
                  { id: 'media', label: 'Media', count: data.media.length },
                  { id: 'compliance', label: 'Category details' },
                  { id: 'submit', label: remaining ? `Submit (${remaining} to do)` : 'Submit' },
                ]}
              />
              {tab === 'details' ? (
                <Section title="Details">
                  <ProductDetailsForm key={data.updatedAt} product={data} editable={editable} onSaved={onSaved} />
                </Section>
              ) : null}
              {tab === 'variants' ? (
                <Section title="Variants" description="Each variant is one pack size or size/colour. Batch tiers sell variants.">
                  <VariantsSection productId={data.id} variants={data.variants} editable={editable} onChanged={product.reload} />
                </Section>
              ) : null}
              {tab === 'media' ? (
                <Section title="Photos, labels and video" description="Media is checked before it appears on your public pages.">
                  <MediaSection productId={data.id} media={data.media} variants={data.variants} requiredRoles={schema.data?.requiredMediaRoles ?? []} editable={editable} onChanged={product.reload} />
                </Section>
              ) : null}
              {tab === 'compliance' ? (
                <Section title="Category details">
                  {category ? (
                    <QueryState query={schema} loadingLabel="Loading category requirements">
                      {(s) => <ComplianceSection key={`${s.complianceSchemaId}:${data.updatedAt}`} product={data} schema={s} editable={editable} onSaved={onSaved} />}
                    </QueryState>
                  ) : categories.loading ? (
                    <StatePanel kind="loading" title="Loading category" description="" />
                  ) : (
                    <Notice>This product&apos;s category is no longer available. Contact support.</Notice>
                  )}
                </Section>
              ) : null}
              {tab === 'submit' ? (
                <Section title="Submit for review" description="Reviewers check labels, claims and category rules. Approved products can be used in any number of batches.">
                  <SubmitSection product={data} schema={schema.data ?? null} onSubmitted={(next) => product.setData(next)} />
                </Section>
              ) : null}
            </>
          );
        }}
      </QueryState>
    </WorkspaceShell>
  );
}
