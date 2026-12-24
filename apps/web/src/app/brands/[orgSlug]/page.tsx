import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BatchCard } from '@/components/public/batch-card';
import { PublicFrame } from '@/components/public/public-frame';
import { SellerDisclosure, TrackRecord } from '@/components/public/seller-disclosure';
import { TrackPageView } from '@/lib/analytics/track-page-view';
import { loadBrandPage } from '@/lib/public-data';

export const revalidate = 300;

export function generateStaticParams(): Array<{ orgSlug: string }> {
  return [];
}

interface PageProps {
  params: Promise<{ orgSlug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { orgSlug } = await params;
  const data = await loadBrandPage(orgSlug).catch(() => undefined);
  if (!data) return { title: 'Maker not found', robots: { index: false, follow: true } };
  const { brand } = data;
  const title = `${brand.displayName}: pre-orders`;
  const description = `Small-batch pre-orders from ${brand.displayName} on HunchLabs. Each batch is made only if it reaches its goal; otherwise everyone is refunded.`;
  const active = brand.activeBatches[0];
  return {
    title,
    description,
    alternates: { canonical: `/brands/${brand.organisationSlug}` },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `/brands/${brand.organisationSlug}`,
      ...(active ? { images: [{ url: `/og/b/${active.publicCode}`, width: 1200, height: 630, alt: title }] } : {}),
    },
  };
}

/** Maker page: live batches first, then products and delivered batches, with seller details. */
export default async function BrandPage({ params }: PageProps) {
  const { orgSlug } = await params;
  const data = await loadBrandPage(orgSlug);
  if (!data) notFound();
  const { brand, trackRecord } = data;
  const href = `/brands/${brand.organisationSlug}`;

  return (
    <PublicFrame maker={{ name: brand.displayName, href, logoUrl: brand.logoUrl }}>
      <TrackPageView pageType="maker" pageId={brand.organisationSlug} />
      <header className="flex flex-col gap-gutter-sm">
        <h1 className="font-headline text-headline-md text-cloud">{brand.displayName}</h1>
        {brand.website ? (
          <a href={brand.website} target="_blank" rel="noreferrer nofollow" className="font-label text-label-lg text-accent-red hover:underline">
            {brand.website.replace(/^https?:\/\//, '')}
          </a>
        ) : null}
        {trackRecord ? <TrackRecord record={trackRecord} /> : null}
      </header>

      <section aria-labelledby="brand-live" className="flex flex-col gap-gutter-md">
        <h2 id="brand-live" className="font-title text-title-md text-cloud">
          Open batches
        </h2>
        {brand.activeBatches.length === 0 ? (
          <p className="font-body text-body-md text-muted">No batch is open right now. Open a product to get notified when the next one starts.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
            {brand.activeBatches.map((card) => (
              <li key={card.id}>
                <BatchCard card={card} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {brand.products.length > 0 ? (
        <section aria-labelledby="brand-products" className="flex flex-col gap-gutter-md">
          <h2 id="brand-products" className="font-title text-title-md text-cloud">
            Products
          </h2>
          <ul className="grid grid-cols-2 gap-gutter-md sm:grid-cols-3 lg:grid-cols-4">
            {brand.products.map((product) => (
              <li key={product.id}>
                <Link href={`${href}/${product.slug}`} className="flex flex-col gap-gutter-xs">
                  {product.primaryImageUrl ? <img src={product.primaryImageUrl} alt="" loading="lazy" className="aspect-square w-full rounded-sm border border-slate object-cover" /> : null}
                  <span className="font-label text-label-lg text-cloud hover:underline">{product.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {brand.pastBatches.length > 0 ? (
        <section aria-labelledby="brand-past" className="flex flex-col gap-gutter-md">
          <h2 id="brand-past" className="font-title text-title-md text-cloud">
            Past batches
          </h2>
          <ul className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
            {brand.pastBatches.map((card) => (
              <li key={card.id}>
                <BatchCard card={card} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="rounded-md border border-slate p-gutter-lg">
        <SellerDisclosure seller={brand.disclosures} />
      </div>
    </PublicFrame>
  );
}
