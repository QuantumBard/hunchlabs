import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BatchCard } from '@/components/public/batch-card';
import { BatchPanel } from '@/components/public/batch-panel';
import { BatchTerms } from '@/components/public/batch-terms';
import { NotifyMeForm } from '@/components/public/notify-me-form';
import { PriceBreakup } from '@/components/public/price-breakup';
import { ProductDisclosures, ProductGallery, ProductStory } from '@/components/public/product-details';
import { PublicFrame } from '@/components/public/public-frame';
import { SellerDisclosure, TrackRecord } from '@/components/public/seller-disclosure';
import { TrackPageView } from '@/lib/analytics/track-page-view';
import { loadBatchPage, loadProductPage, progressSummaryText } from '@/lib/public-data';

export const revalidate = 300;

export function generateStaticParams(): Array<{ orgSlug: string; productSlug: string }> {
  return [];
}

interface PageProps {
  params: Promise<{ orgSlug: string; productSlug: string }>;
}

/** Product + the full public batch for its open batch (if any), so this canonical page carries the terms. */
async function load(orgSlug: string, productSlug: string) {
  const data = await loadProductPage(orgSlug, productSlug);
  if (!data) return null;
  const active = data.product.activeBatch;
  const batchPage = active ? await loadBatchPage(active.publicCode).catch(() => null) : null;
  return { ...data, batch: batchPage?.batch ?? null };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { orgSlug, productSlug } = await params;
  const data = await load(orgSlug, productSlug).catch(() => undefined);
  if (!data) return { title: 'Product not found', robots: { index: false, follow: true } };
  const { product, batch } = data;
  const canonical = `/brands/${product.seller.organisationSlug}/${product.slug}`;
  const title = `${product.title} by ${product.brandName}`;
  const progress = batch ? progressSummaryText(batch) : null;
  const description = progress ? `${product.shortDescription} ${progress}.` : product.shortDescription;
  const active = product.activeBatch;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: 'website',
      title,
      description,
      url: canonical,
      ...(active ? { images: [{ url: `/og/b/${active.publicCode}`, width: 1200, height: 630, alt: title }] } : {}),
    },
    ...(active ? { twitter: { card: 'summary_large_image' as const, title, description, images: [`/og/b/${active.publicCode}`] } } : {}),
  };
}

/** Canonical product page (`/brands/{org}/{product}`): product disclosures plus its open batch. */
export default async function ProductPage({ params }: PageProps) {
  const { orgSlug, productSlug } = await params;
  const data = await load(orgSlug, productSlug);
  if (!data) notFound();
  const { product, trackRecord, batch } = data;
  const makerHref = `/brands/${product.seller.organisationSlug}`;
  const past = product.pastBatches.filter((card) => card.id !== product.activeBatch?.id);

  return (
    <PublicFrame maker={{ name: product.seller.displayName, href: makerHref }}>
      <TrackPageView pageType="batch" pageId={product.activeBatch?.id ?? product.id} />
      <div className="grid grid-cols-1 gap-gutter-xl md:grid-cols-2">
        <ProductGallery product={product} />
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <Link href={makerHref} className="font-label text-label-lg text-accent-red hover:underline">
              {product.brandName}
            </Link>
            <h1 className="font-headline text-headline-md text-cloud">{product.title}</h1>
            <p className="font-body text-body-lg text-muted">{product.shortDescription}</p>
          </div>
          {batch ? (
            <BatchPanel batch={batch} productId={product.id} />
          ) : (
            <section aria-labelledby="no-batch" className="flex flex-col gap-gutter-sm rounded-md border border-slate bg-carbon p-gutter-lg">
              <h2 id="no-batch" className="font-label text-label-lg text-cloud">
                No batch is open right now
              </h2>
              <NotifyMeForm target={{ kind: 'product', productId: product.id }} about={`when ${product.seller.displayName} opens the next batch`} makerName={product.seller.displayName} />
            </section>
          )}
        </div>
      </div>

      {batch ? (
        <>
          <BatchTerms batch={batch} />
          <PriceBreakup batch={batch} />
        </>
      ) : null}
      <ProductStory product={product} />
      <ProductDisclosures product={product} />

      {past.length > 0 ? (
        <section aria-labelledby="product-past" className="flex flex-col gap-gutter-md">
          <h2 id="product-past" className="font-title text-title-md text-cloud">
            Earlier batches
          </h2>
          <ul className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
            {past.map((card) => (
              <li key={card.id}>
                <BatchCard card={card} showProduct={false} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-col gap-gutter-md rounded-md border border-slate p-gutter-lg">
        <SellerDisclosure seller={product.seller} />
        {trackRecord ? <TrackRecord record={trackRecord} /> : null}
      </div>
    </PublicFrame>
  );
}
