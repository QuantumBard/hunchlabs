import type { PublicBatchDto } from '@hunchlabs/contracts';
import { Badge, Money } from '@hunchlabs/ui';

/**
 * Every price a buyer can pay, up front (no drip pricing, CCPA dark-pattern guidelines 2023):
 * tier prices (GST included), MRP, unit sale price, and the delivery fee for each zone.
 */
export function PriceBreakup({ batch }: { batch: Pick<PublicBatchDto, 'tiers' | 'zones' | 'releasePolicy'> }) {
  return (
    <section aria-labelledby="price-breakup" className="flex flex-col gap-gutter-md">
      <h2 id="price-breakup" className="font-title text-title-md text-cloud">
        Price breakup
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse font-body text-body-md">
          <caption className="sr-only">Prices for each option</caption>
          <thead>
            <tr className="border-b border-slate text-left font-label text-label-sm text-muted">
              <th scope="col" className="py-2 pr-gutter-sm font-normal">
                Option
              </th>
              <th scope="col" className="py-2 pr-gutter-sm font-normal">
                Price (incl. GST)
              </th>
              <th scope="col" className="py-2 pr-gutter-sm font-normal">
                MRP
              </th>
              <th scope="col" className="py-2 font-normal">
                Per unit
              </th>
            </tr>
          </thead>
          <tbody>
            {batch.tiers.map((tier) => (
              <tr key={tier.id} className="border-b border-slate/60 align-top">
                <th scope="row" className="py-2 pr-gutter-sm text-left font-normal text-cloud">
                  <span className="block">{tier.label}</span>
                  <span className="block font-label text-label-sm text-muted">
                    {tier.variantName}
                    {tier.unitsPerItem > 1 ? ` · pack of ${tier.unitsPerItem}` : ''} · up to {tier.maxQtyPerBuyer} per buyer
                  </span>
                  {tier.soldOut ? (
                    <Badge tone="warning" className="mt-1">
                      Sold out
                    </Badge>
                  ) : null}
                </th>
                <td className="py-2 pr-gutter-sm">
                  <Money minor={tier.priceMinor} className="text-cloud" />
                </td>
                <td className="py-2 pr-gutter-sm text-muted">
                  <Money minor={tier.mrpMinor} />
                </td>
                <td className="py-2 text-muted">{tier.unitSalePriceLabel ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-gutter-xs">
        <h3 className="font-label text-label-lg text-cloud">Delivery</h3>
        <ul className="flex flex-col gap-0.5 font-body text-body-md text-muted">
          {batch.zones.map((zone) => (
            <li key={zone.code}>
              {zone.label} ({zone.coverageSummary}): <Money minor={zone.deliveryFeeMinor} zeroAsFree className="text-cloud" />
            </li>
          ))}
        </ul>
      </div>
      <p className="font-body text-body-md text-muted">
        The price you see is what you pay: item price plus the delivery fee for your PIN code. No other charges.
        {batch.releasePolicy.maxPreorderTotalMinor !== null ? (
          <>
            {' '}
            Each pre-order can be up to <Money minor={batch.releasePolicy.maxPreorderTotalMinor} paise="never" /> including delivery.
          </>
        ) : null}
      </p>
    </section>
  );
}
