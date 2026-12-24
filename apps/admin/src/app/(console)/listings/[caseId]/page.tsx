import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { Badge } from '@hunchlabs/ui';

import { CaseReview, SubjectDrift } from '@/components/case-review';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { KeyValueList, PageHeader, Section } from '@/components/page-header';
import { createAdminClient } from '@/lib/api/admin-client';
import { load } from '@/lib/api/load';
import { requireStaff } from '@/lib/auth/session';
import { productSubject } from '@/lib/decisions/case-subject';
import { formatMoney, label } from '@/lib/format';
import { sectionPermissions } from '@/lib/nav';

export const dynamic = 'force-dynamic';

export default async function ListingCasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const { staff, accessToken, allowed } = await requireStaff({ anyOf: sectionPermissions('/listings') });
  if (!allowed) return <NoAccess section="listing review" />;
  const client = createAdminClient(accessToken);
  const kase = await load('GET /v1/admin/moderation/cases/:caseId', () => client.moderation.caseDetail(caseId));
  if (!kase.ok) {
    return (
      <>
        <PageHeader title="Listing review" description={`Case ${caseId}`} />
        <EndpointState error={kase.error} subject="this case" />
      </>
    );
  }
  const { parts, drift } = productSubject(kase.data.subject);
  const product = parts.product;
  return (
    <>
      <PageHeader title={product ? `Listing: ${product.title}` : 'Listing review'} description="Check the label images against every declared field before approving." />
      <CaseReview kase={kase.data} client={client} revalidate={`/listings/${caseId}`} canDecide={staff.permissions.includes(PLATFORM_PERMISSIONS.MODERATION_DECIDE)} now={new Date()}>
        <SubjectDrift parts={drift} />
        {product ? (
          <>
            <div className="grid grid-cols-1 gap-gutter-lg 2xl:grid-cols-2">
              <Section title="Declared fields">
                <KeyValueList
                  items={[
                    ['Brand', product.brandName],
                    ['HSN / GST', `${product.hsnCode} · ${(product.gstRateBps / 100).toFixed(2)} %`],
                    ['Country of origin', product.countryOfOrigin],
                    ['Manufacturer', `${product.manufacturerName}, ${product.manufacturerAddress}`],
                    ['Packer', product.packerName ? `${product.packerName}, ${product.packerAddress ?? ''}` : '—'],
                    ...Object.entries(product.complianceAttributes).map(([key, value]) => [label(key), typeof value === 'string' ? value : JSON.stringify(value)] as const),
                  ]}
                />
              </Section>
              <Section title="Label and product images" description="Signed URLs; renders are flagged.">
                <div className="grid grid-cols-2 gap-gutter-sm">
                  {product.media.map((media) => (
                    <figure key={media.id} className="flex flex-col gap-gutter-xs">
                      {media.url ? <img src={media.derivatives?.detail ?? media.url} alt={media.altText} className="rounded-md border border-slate" /> : <div className="rounded-md border border-dashed border-slate p-gutter-lg text-muted">No URL</div>}
                      <figcaption className="font-label text-label-sm text-muted">
                        {label(media.role)}
                        {media.isRender ? ' · render' : ''} · {label(media.moderationStatus)}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </Section>
            </div>
            <Section title="Claims" description="Each claim needs substantiation (lab report or certificate).">
              {product.claims.length === 0 ? (
                <p className="text-body-md text-muted">No claims.</p>
              ) : (
                <ul className="flex flex-col gap-gutter-xs">
                  {product.claims.map((claim) => (
                    <li key={claim.text} className="flex flex-wrap items-center gap-gutter-sm">
                      <span className="text-body-md text-cloud">{claim.text}</span>
                      {claim.substantiationAssetId ? <Badge tone="success">Evidence attached</Badge> : <Badge tone="error">No evidence</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Variants">
              <KeyValueList items={product.variants.map((variant) => [variant.name, `${variant.sku} · MRP ${formatMoney(variant.mrpMinor)} · ${variant.netQuantityValue} ${variant.netQuantityUnit}`] as const)} />
            </Section>
          </>
        ) : (
          <p className="text-body-md text-muted">The case has no product snapshot.</p>
        )}
      </CaseReview>
    </>
  );
}
