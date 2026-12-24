import type { SellerDisclosureDto, SellerTrackRecordDto } from '@hunchlabs/contracts';
import { Badge } from '@hunchlabs/ui';
import { formatIstDate } from '@/lib/public-data/format';

function formatPhone(e164: string): string {
  const match = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return match ? `+91 ${match[1]} ${match[2]}` : e164;
}

const BADGE_LABELS: Record<SellerTrackRecordDto['badges'][number], string> = {
  VERIFIED_SELLER: 'Verified maker',
  FSSAI_VERIFIED: 'FSSAI licence checked',
  GST_VERIFIED: 'GSTIN checked',
  ON_TIME_DELIVERY: 'Ships on time',
  FOUNDING_MAKER: 'Founding maker',
};

/** Track record facts that are true and countable; nothing shown when there is no history yet. */
export function TrackRecord({ record }: { record: SellerTrackRecordDto }) {
  const facts: string[] = [];
  if (record.batchesDelivered > 0) {
    facts.push(`${record.batchesDelivered} ${record.batchesDelivered === 1 ? 'batch' : 'batches'} delivered (${record.batchesDeliveredOnTime} on time)`);
  }
  if (record.batchesFunded > 0) facts.push(`${record.batchesFunded} ${record.batchesFunded === 1 ? 'batch' : 'batches'} reached the goal`);
  if (record.batchesFailed > 0) facts.push(`${record.batchesFailed} didn't reach the goal (everyone was refunded)`);
  if (record.verifiedSince) facts.push(`Verified since ${formatIstDate(record.verifiedSince)}`);
  if (facts.length === 0 && record.badges.length === 0) return null;
  return (
    <div className="flex flex-col gap-gutter-sm">
      {record.badges.length > 0 ? (
        <div className="flex flex-wrap gap-gutter-xs">
          {record.badges.map((badge) => (
            <Badge key={badge} tone="success">
              {BADGE_LABELS[badge]}
            </Badge>
          ))}
        </div>
      ) : null}
      {facts.length > 0 ? (
        <ul className="flex flex-col gap-0.5 font-body text-body-md text-muted">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      ) : (
        <p className="font-body text-body-md text-muted">This is the maker&apos;s first batch on HunchLabs.</p>
      )}
    </div>
  );
}

/**
 * Seller details every batch page must show (Consumer Protection (E-Commerce) Rules, 2020 as
 * amended 2026, rule 5(3); Plan 02 §4.4): legal name, address, GSTIN, FSSAI licence for food,
 * customer care and the seller's grievance officer (their published contacts, not an owner's).
 */
export function SellerDisclosure({
  seller,
  className,
  headingId = 'seller-details',
  headingLevel = 2,
}: {
  seller: SellerDisclosureDto;
  className?: string;
  /** Unique per page when the block appears more than once. */
  headingId?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <section aria-labelledby={headingId} className={className}>
      <Heading id={headingId} className="font-title text-title-md text-cloud">
        Sold by
      </Heading>
      <dl className="mt-gutter-sm grid grid-cols-1 gap-x-gutter-lg gap-y-gutter-sm font-body text-body-md sm:grid-cols-2">
        <div>
          <dt className="font-label text-label-sm text-muted">Seller</dt>
          <dd className="text-cloud">
            {seller.legalName}
            {seller.legalName !== seller.displayName ? <span className="text-muted"> (trading as {seller.displayName})</span> : null}
          </dd>
        </div>
        <div>
          <dt className="font-label text-label-sm text-muted">GSTIN</dt>
          <dd className="text-cloud">{seller.gstin ?? 'Not GST-registered'}</dd>
        </div>
        {seller.fssaiLicenceNumber ? (
          <div>
            <dt className="font-label text-label-sm text-muted">FSSAI licence no.</dt>
            <dd className="text-cloud tabular-nums">{seller.fssaiLicenceNumber}</dd>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <dt className="font-label text-label-sm text-muted">Registered address</dt>
          <dd className="text-cloud">{seller.registeredAddress}</dd>
        </div>
        <div>
          <dt className="font-label text-label-sm text-muted">Customer care</dt>
          <dd className="text-cloud">
            <a href={`mailto:${seller.supportEmail}`} className="hover:underline">
              {seller.supportEmail}
            </a>
            {' · '}
            <a href={`tel:${seller.supportPhoneE164}`} className="hover:underline">
              {formatPhone(seller.supportPhoneE164)}
            </a>
          </dd>
        </div>
        <div>
          <dt className="font-label text-label-sm text-muted">Grievance officer</dt>
          <dd className="flex flex-col text-cloud">
            <span>
              {seller.grievanceOfficerName}
              {seller.grievanceOfficerDesignation ? <span className="text-muted">, {seller.grievanceOfficerDesignation}</span> : null}
            </span>
            <span>
              <a href={`mailto:${seller.grievanceEmail}`} className="hover:underline">
                {seller.grievanceEmail}
              </a>
              {seller.grievancePhoneE164 ? (
                <>
                  {' · '}
                  <a href={`tel:${seller.grievancePhoneE164}`} className="hover:underline">
                    {formatPhone(seller.grievancePhoneE164)}
                  </a>
                </>
              ) : null}
            </span>
          </dd>
        </div>
      </dl>
      <p className="mt-gutter-sm font-body text-body-sm text-muted">
        HunchLabs is the marketplace: the maker sells and ships this product. Complaints are acknowledged within 48 hours and resolved within one month.
      </p>
    </section>
  );
}
