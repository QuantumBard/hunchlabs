import type { Metadata } from 'next';
import { CheckCircle2 } from 'lucide-react';
import { Badge, Card } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { CtaLink, Section, SectionHeader } from '../_components/marketing-ui';
import { COPY, EXAMPLES, PRICING, formatInr, pageMetadata, pct } from '../_lib/site';
import { PayoutCalculator } from './_components/payout-calculator';

export const metadata: Metadata = pageMetadata({
  title: 'Pricing: free until your batch fills',
  description: `${COPY.pricingLine} No fee for buyers. Founding Makers pay 0% on their first batch.`,
  path: '/pricing',
});

/** Launch pricing (Plan 03 §6.1 = Plan 02 D-3). One number, no per-transaction add-ons. */
const PRICE_ROWS = [
  {
    item: 'Account, products, batch drafts, previews and interest lists',
    price: formatInr(0),
    note: 'Unlimited drafts.',
  },
  { item: 'Launching a batch', price: formatInr(0), note: 'Free until your batch fills.' },
  {
    item: 'Success fee, when your batch meets its goal',
    price: `${pct(PRICING.successFeeBps)} + GST`,
    note: `${pct(PRICING.successFeeBps)} of the pre-order value you dispatch (GST-inclusive), plus GST at 18% on our fee. Payment processing is included. Pre-orders that end in a refund carry no fee.`,
  },
  {
    item: 'Batch misses its goal',
    price: formatInr(0),
    note: 'You pay nothing, and every buyer gets a full refund.',
  },
  {
    item: 'Buyer fee',
    price: formatInr(PRICING.buyerFeeRupees),
    note: 'Buyers pay the price on your batch page. Any delivery charge you set is part of the first price they see.',
  },
] as const;

const NOT_CHARGED = [
  'No monthly subscription',
  'No setup fee per batch',
  'No fee on pre-orders that are cancelled or end in a refund',
  'No fee for buyers',
] as const;

export default function PricingPage() {
  return (
    <>
      <TrackPageView pageType="pricing" />

      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              Pricing in INR · No subscription
            </Badge>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-4xl text-balance">
              {COPY.pricingLine}
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose">{COPY.pricingDetail}</p>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <CtaLink href="/waitlist">{COPY.prelaunchCta}</CtaLink>
              <CtaLink href="#calculator" variant="secondary">
                Estimate your payout
              </CtaLink>
            </div>
          </div>
          <Card variant="glass" redEdge className="lg:col-span-5 flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              We only earn if your batch fills
            </span>
            <ul className="flex flex-col gap-gutter-sm">
              {NOT_CHARGED.map((item) => (
                <li key={item} className="flex items-center gap-gutter-sm font-body text-body-md text-cloud">
                  <CheckCircle2 className="w-5 h-5 text-accent-red shrink-0" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </section>

      {/* PRICE TABLE */}
      <Section tinted labelledBy="price-table-heading">
        <SectionHeader id="price-table-heading" eyebrow="Launch pricing" title="One number, only when it works" />
        <div className="overflow-x-auto rounded-md border border-slate bg-carbon">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">HunchLabs launch pricing for makers</caption>
            <thead>
              <tr className="border-b border-slate">
                <th scope="col" className="p-gutter-md font-label text-label-sm text-muted">
                  What
                </th>
                <th scope="col" className="p-gutter-md font-label text-label-sm text-muted">
                  Price
                </th>
                <th scope="col" className="p-gutter-md font-label text-label-sm text-muted">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate/60 font-body text-body-md">
              {PRICE_ROWS.map((row) => (
                <tr key={row.item}>
                  <th scope="row" className="p-gutter-md text-cloud font-normal align-top">
                    {row.item}
                  </th>
                  <td className="p-gutter-md text-accent-red tabular-nums align-top whitespace-nowrap">{row.price}</td>
                  <td className="p-gutter-md text-muted align-top">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="font-label text-label-sm text-muted">{COPY.gstLine}</p>
      </Section>

      {/* FOUNDING MAKERS */}
      <Section labelledBy="founding-heading">
        <SectionHeader
          id="founding-heading"
          eyebrow="Founding Makers"
          title="0% for the makers who help us get this right"
          intro="Founding places have real, fixed limits. They are given as fee credits on your batches, never as cash."
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
          <Card variant="elevated" redEdge className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm text-accent-red">First {PRICING.foundingMakerCount} makers</span>
            <h3 className="font-title text-title-lg text-cloud">0% on your first batch</h3>
            <p className="font-body text-body-md text-muted">
              In return, we ask for weekly feedback and your consent to publish a case study of your batch.
            </p>
          </Card>
          <Card className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm text-accent-red">Next {PRICING.founding50Count} makers</span>
            <h3 className="font-title text-title-lg text-cloud">
              0% on your first {formatInr(PRICING.founding50WaiverRupees)} of dispatched orders
            </h3>
            <p className="font-body text-body-md text-muted">After that, the standard success fee applies.</p>
          </Card>
        </div>
        <p className="font-label text-label-sm text-muted max-w-prose">
          If you post about HunchLabs while you have a Founding Maker benefit, label the post as a partnership (for
          example “Collaboration” or “Partnership”), as the ASCI guidelines require.
        </p>
      </Section>

      {/* CALCULATOR */}
      <Section tinted labelledBy="calculator-heading">
        <SectionHeader
          id="calculator-heading"
          eyebrow="Payout estimate"
          title="See what a dispatched batch pays you"
          intro={`Try the example first batch: ${EXAMPLES.firstBatch.units} packs × ${formatInr(EXAMPLES.firstBatch.unitPriceRupees)} = ${formatInr(EXAMPLES.firstBatch.goalRupees)}.`}
        />
        <PayoutCalculator defaultRupees={EXAMPLES.firstBatch.goalRupees} />
        <p className="font-body text-body-md text-muted max-w-prose">
          {COPY.cashBeforeCostGeneric} {COPY.batchTermsNote}
        </p>
      </Section>

      {/* CTA */}
      <Section labelledBy="pricing-cta-heading">
        <Card variant="glass" redEdge className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h2 id="pricing-cta-heading" className="font-title text-title-lg text-cloud">
              Free to plan, free to launch.
            </h2>
            <p className="font-body text-body-md text-muted">
              Join the waitlist and we’ll invite you when your cohort opens.
            </p>
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            <CtaLink href="/waitlist">{COPY.prelaunchCta}</CtaLink>
            <CtaLink href="/faq" variant="secondary">
              Read the FAQ
            </CtaLink>
          </div>
        </Card>
      </Section>
    </>
  );
}
