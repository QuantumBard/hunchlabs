import { ImageResponse } from 'next/og';

import { COPY, siteUrl } from '../(marketing)/_lib/site';
import { OG_SITE_CACHE_CONTROL, OG_SIZE, ogText } from './_lib/card-model';
import { SiteCard } from './_lib/cards';

/** Default share card for every marketing page (`pageMetadata` → `/og`). */
export const revalidate = 86400;

export function GET() {
  const host = siteUrl().replace(/^https?:\/\//, '');
  return new ImageResponse(
    <SiteCard
      headline={ogText(COPY.heroH1, 90)}
      subline={ogText(`All-or-nothing pre-orders for Indian makers. ${COPY.refundGeneric}`, 140)}
      footnote={ogText(host, 60)}
    />,
    { ...OG_SIZE, headers: { 'Cache-Control': OG_SITE_CACHE_CONTROL } },
  );
}
