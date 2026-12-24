import type { PublicProductDto } from '@hunchlabs/contracts';
import { Badge, Money, humaniseEnum } from '@hunchlabs/ui';

type Media = PublicProductDto['media'][number];

const LABEL_ROLES = new Set(['LABEL_FRONT', 'LABEL_BACK', 'NUTRITION_PANEL', 'SIZE_CHART']);

function mediaUrl(media: Media, size: 'card' | 'detail' | 'thumb' = 'detail'): string | null {
  return media.derivatives?.[size] ?? media.url;
}

/** Product photos: primary first, then gallery; label and size-chart images in their own row. */
export function ProductGallery({ product, fallbackImageUrl, fallbackIsRender }: { product: Pick<PublicProductDto, 'media' | 'title'> | null; fallbackImageUrl?: string | null; fallbackIsRender?: boolean }) {
  const media = [...(product?.media ?? [])].filter((item) => mediaUrl(item) && item.role !== 'VIDEO').sort((a, b) => (a.role === 'PRIMARY' ? -1 : b.role === 'PRIMARY' ? 1 : a.displayOrder - b.displayOrder));
  const photos = media.filter((item) => !LABEL_ROLES.has(item.role));
  const labels = media.filter((item) => LABEL_ROLES.has(item.role));
  const primary = photos[0];
  const primaryUrl = primary ? mediaUrl(primary) : (fallbackImageUrl ?? null);
  const primaryIsRender = primary ? primary.isRender : Boolean(fallbackIsRender);
  if (!primaryUrl) return null;
  return (
    <div className="flex flex-col gap-gutter-sm">
      <figure className="relative overflow-hidden rounded-md border border-slate bg-carbon">
        <img src={primaryUrl} alt={primary?.altText ?? product?.title ?? ''} className="aspect-square w-full object-cover" />
        {primaryIsRender ? (
          <figcaption className="absolute left-gutter-sm top-gutter-sm">
            <Badge tone="warning">Prototype render, not a photo</Badge>
          </figcaption>
        ) : null}
      </figure>
      {photos.length > 1 || labels.length > 0 ? (
        <ul className="flex flex-wrap gap-gutter-xs" aria-label="More photos">
          {[...photos.slice(1), ...labels].map((item) => (
            <li key={item.id}>
              <a href={mediaUrl(item, 'detail') ?? '#'} target="_blank" rel="noreferrer" className="block">
                <img src={mediaUrl(item, 'thumb') ?? ''} alt={item.altText} loading="lazy" className="h-20 w-20 rounded-sm border border-slate object-cover" />
              </a>
              {item.isRender ? <span className="sr-only">Prototype render</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function formatValue(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return value.toLocaleString('en-IN');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    const parts = value.map(formatValue).filter((part): part is string => part !== null);
    return parts.length > 0 ? parts.join(', ') : null;
  }
  if (typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>)
      .map(([key, inner]) => {
        const text = formatValue(inner);
        return text ? `${humaniseKey(key)}: ${text}` : null;
      })
      .filter((part): part is string => part !== null);
    return parts.length > 0 ? parts.join('; ') : null;
  }
  return null;
}

function humaniseKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Mandatory declarations (Legal Metrology, FSS labelling, country of origin) as the API sends them. */
export function ProductDisclosures({ product }: { product: Pick<PublicProductDto, 'disclosures' | 'countryOfOrigin' | 'variants'> }) {
  const rows = Object.entries(product.disclosures)
    .map(([key, value]) => ({ key, label: humaniseKey(key), value: formatValue(value) }))
    .filter((row): row is { key: string; label: string; value: string } => row.value !== null);
  return (
    <section aria-labelledby="product-disclosures" className="flex flex-col gap-gutter-md">
      <h2 id="product-disclosures" className="font-title text-title-md text-cloud">
        Product details
      </h2>
      <dl className="grid grid-cols-1 gap-x-gutter-lg gap-y-gutter-sm font-body text-body-md sm:grid-cols-2">
        <div>
          <dt className="font-label text-label-sm text-muted">Country of origin</dt>
          <dd className="text-cloud">{product.countryOfOrigin === 'IN' ? 'India' : product.countryOfOrigin}</dd>
        </div>
        {rows.map((row) => (
          <div key={row.key}>
            <dt className="font-label text-label-sm text-muted">{row.label}</dt>
            <dd className="whitespace-pre-line text-cloud">{row.value}</dd>
          </div>
        ))}
      </dl>
      {product.variants.length > 0 ? (
        <div className="flex flex-col gap-gutter-xs">
          <h3 className="font-label text-label-lg text-cloud">Sizes and net quantity</h3>
          <ul className="flex flex-col gap-0.5 font-body text-body-md text-muted">
            {product.variants.map((variant) => (
              <li key={variant.id}>
                {variant.name}: {variant.netQuantityValue.toLocaleString('en-IN')} {variant.netQuantityUnit} · MRP <Money minor={variant.mrpMinor} /> (incl. of all taxes)
                {variant.unitSalePriceLabel ? ` · ${variant.unitSalePriceLabel}` : ''}
                {Object.keys(variant.attributes).length > 0 ? ` · ${Object.entries(variant.attributes).map(([k, v]) => `${humaniseEnum(k)} ${v}`).join(', ')}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** Long description and maker story. */
export function ProductStory({ product }: { product: Pick<PublicProductDto, 'description' | 'story' | 'brandName'> }) {
  return (
    <section aria-labelledby="product-about" className="flex flex-col gap-gutter-sm">
      <h2 id="product-about" className="font-title text-title-md text-cloud">
        About this product
      </h2>
      <p className="whitespace-pre-line font-body text-body-md text-muted">{product.description}</p>
      {product.story ? (
        <>
          <h3 className="font-label text-label-lg text-cloud">From {product.brandName}</h3>
          <p className="whitespace-pre-line font-body text-body-md text-muted">{product.story}</p>
        </>
      ) : null}
    </section>
  );
}
