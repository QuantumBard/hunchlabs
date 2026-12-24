import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@hunchlabs/ui';
import { BatchPanel } from '@/components/public/batch-panel';
import { BatchTerms } from '@/components/public/batch-terms';
import { BatchUpdates } from '@/components/public/batch-updates';
import { PriceBreakup } from '@/components/public/price-breakup';
import { ProductDisclosures, ProductGallery, ProductStory } from '@/components/public/product-details';
import { PublicFrame } from '@/components/public/public-frame';
import { SellerDisclosure, TrackRecord } from '@/components/public/seller-disclosure';
import { TrackPageView } from '@/lib/analytics/track-page-view';
import { loadBatchPage, progressSummaryText } from '@/lib/public-data';

/**
 * ISR (Plan 02 §14.4, ≤ 10 minutes): the page refreshes at most every 5 minutes. Its fetches carry
 * the `public:batch:{code}` tag, but nothing calls `revalidateTag` yet (on-demand refresh on batch
 * writes is deferred), so progress and status can lag by up to 5 minutes.
 */
export const revalidate = 300;

/** Rendered on first visit, then cached; nothing is fetched at build time. */
export function generateStaticParams(): Array<{ code: string }> {
  return [];
}

interface PageProps {
  params: Promise<{ code: string }>;
}

async function load(code: string) {
  try {
    return await loadBatchPage(code);
  } catch {
    return undefined;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const data = await load(code);
  if (!data) return { title: data === null ? 'Batch not found' : 'Batch', robots: { index: false, follow: true } };
  const { batch } = data;
  const title = `${batch.product.title} by ${batch.seller.displayName}: pre-order batch #${batch.number}`;
  const progress = progressSummaryText(batch);
  const description = progress ? `${batch.product.shortDescription} ${progress}.` : batch.product.shortDescription;
  const image = `/og/b/${batch.publicCode}`;
  return {
    title,
    description,
    // The product page is canonical (growth's sitemap lists it); share links point here.
    alternates: { canonical: `/brands/${batch.seller.organisationSlug}/${batch.product.slug}` },
    openGraph: { type: 'website', title, description, url: `/b/${batch.publicCode}`, images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

/** Public batch page (`/b/{code}`): maker first, real numbers only, terms from the batch itself. */
export default async function PublicBatchPage({ params }: PageProps) {
  const { code } = await params;
  const data = await loadBatchPage(code);
  if (!data) notFound();
  const { batch, product, trackRecord } = data;
  const makerHref = `/brands/${batch.seller.organisationSlug}`;

  return (
    <PublicFrame maker={{ name: batch.seller.displayName, href: makerHref }}>
      <TrackPageView pageType="batch" pageId={batch.id} />
      <div className="grid grid-cols-1 gap-gutter-xl md:grid-cols-2">
        <ProductGallery product={product} fallbackImageUrl={batch.product.primaryImageUrl} fallbackIsRender={batch.product.isRender} />
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <Link href={makerHref} className="font-label text-label-lg text-accent-red hover:underline">
              {batch.product.brandName}
            </Link>
            <h1 className="font-headline text-headline-md text-cloud">{batch.product.title}</h1>
            <p className="font-body text-body-lg text-muted">{batch.product.shortDescription}</p>
            {batch.seller.verified ? (
              <div>
                <Badge tone="success">Verified maker</Badge>
              </div>
            ) : null}
          </div>
          <BatchPanel batch={batch} productId={batch.product.id} />
        </div>
      </div>

      <BatchTerms batch={batch} />
      <PriceBreakup batch={batch} />
      <BatchUpdates updates={batch.updates} makerName={batch.seller.displayName} />
      {product ? (
        <>
          <ProductStory product={product} />
          <ProductDisclosures product={product} />
        </>
      ) : null}
      <div className="flex flex-col gap-gutter-md rounded-md border border-slate p-gutter-lg">
        <SellerDisclosure seller={batch.seller} />
        {trackRecord ? <TrackRecord record={trackRecord} /> : null}
      </div>
    </PublicFrame>
  );
}
