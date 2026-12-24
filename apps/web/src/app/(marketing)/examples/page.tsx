import type { Metadata } from 'next';
import { CalendarCheck, Landmark, MapPin, RotateCcw, Store } from 'lucide-react';
import { Badge, Card, DemoDataBadge } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { CtaLink, Section } from '../_components/marketing-ui';
import { COPY, DEFAULT_RELEASE, EXAMPLES, formatInr, pageMetadata, pct } from '../_lib/site';
import { SampleBatchTabs } from './_components/sample-batch-tabs';

export const metadata: Metadata = pageMetadata({
  title: 'Sample batch page',
  description:
    'See what buyers and makers see on an all-or-nothing batch page: the rule, the refund, ships-by dates and progress from real orders. Illustrative data.',
  path: '/examples',
});

/**
 * Illustrative sample batch built on the first-batch example (Plan 03 §13 #9/#10). Every number is
 * consistent: 200 packs × ₹450 = ₹90,000 goal; 99 single packs + 21 family packs = 162 packs =
 * ₹72,900 from 120 buyers (81%); 1,700 page views → 120 paid pre-orders ≈ 7%.
 */
const example = EXAMPLES.firstBatch;
const SAMPLE = {
  product: 'Baked millet chips',
  maker: 'Example Millet Kitchen (illustrative maker)',
  city: 'Bengaluru, Karnataka',
  cutoff: '15 Mar 2027',
  shipsFrom: '1 Apr 2027',
  shipsBy: '20 Apr 2027',
  dispatchDeadline: '27 Apr 2027',
  asOf: '2 Mar 2027, 6:00 pm',
  committedRupees: 72_900,
  buyers: 120,
  packs: 162,
  interested: 46,
  pageViews: 1_700,
  checkoutsStarted: 260,
} as const;
const progressPct = Math.round((SAMPLE.committedRupees / example.goalRupees) * 100);
const toGoRupees = example.goalRupees - SAMPLE.committedRupees;

const TIERS = [
  { name: 'Single pack (150 g)', price: example.unitPriceRupees, limit: 'Up to the batch size' },
  { name: 'Family pack (3 × 150 g)', price: example.unitPriceRupees * 3, limit: 'Limited to 30 family packs' },
] as const;

const CHANNELS = [
  { label: 'WhatsApp', preorders: 70 },
  { label: 'Instagram', preorders: 32 },
  { label: 'QR code at stalls', preorders: 11 },
  { label: 'Direct', preorders: 7 },
] as const;

const RELEASE_SENTENCE = `When the goal is met, the maker can draw up to ${pct(DEFAULT_RELEASE.advanceMaxBps)} to pay their supplier against a verified order. The rest is released only when your order ships (${pct(DEFAULT_RELEASE.dispatchBps)}) and after delivery (${pct(DEFAULT_RELEASE.holdbackBps)}). If the maker doesn’t ship, you get a full refund: the held amount plus HunchLabs Buyer Protection for the rest (up to ${formatInr(DEFAULT_RELEASE.buyerProtectionCapRupees)} per pre-order).`;

function BuyerView() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
        <Card className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-cloud">Progress</h2>
            <span className="font-label text-label-sm text-muted">Updated {SAMPLE.asOf} (sample)</span>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap justify-between gap-gutter-sm font-body text-body-md">
              <span className="text-cloud tabular-nums">
                {formatInr(SAMPLE.committedRupees)} of {formatInr(example.goalRupees)}
              </span>
              <span className="text-accent-red tabular-nums">{progressPct}% of the goal</span>
            </div>
            <div
              className="w-full h-2.5 rounded-full bg-slate overflow-hidden"
              role="img"
              aria-label={`${progressPct}% of the batch goal, illustrative`}
            >
              <div className="h-full bg-signal-red rounded-full" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="font-label text-label-sm text-muted tabular-nums">
              {SAMPLE.buyers} buyers · about {SAMPLE.packs} of {example.units} packs · {formatInr(toGoRupees)} to go
            </span>
          </div>
          <p className="font-label text-label-sm text-muted">
            Counts only paid, non-cancelled pre-orders. Progress appears once a batch reaches 10% of its goal or 10
            buyers.
          </p>
        </Card>

        <Card className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-cloud">Choose your pack</h2>
          <ul className="divide-y divide-slate/60">
            {TIERS.map((tier) => (
              <li key={tier.name} className="py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="flex flex-col">
                  <span className="font-body text-body-md text-cloud">{tier.name}</span>
                  <span className="font-label text-label-sm text-muted">{tier.limit}</span>
                </span>
                <span className="font-title text-title-md text-cloud tabular-nums">{formatInr(tier.price)}</span>
              </li>
            ))}
          </ul>
          <p className="flex items-start gap-gutter-sm font-body text-body-md text-muted">
            <MapPin className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              {`Prices include GST. Delivery is free to Bengaluru PIN codes and ${formatInr(60)} elsewhere in Karnataka, and your total including delivery is shown before you pay.`}
            </span>
          </p>
        </Card>
      </div>

      <div className="lg:col-span-5 flex flex-col gap-gutter-lg">
        <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
          <div className="flex items-start gap-gutter-sm">
            <CalendarCheck className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
            <p className="font-body text-body-md text-cloud">
              {`Ships together between ${SAMPLE.shipsFrom} and ${SAMPLE.shipsBy}. Not shipped by ${SAMPLE.dispatchDeadline}? Full refund.`}
            </p>
          </div>
          <div className="flex items-start gap-gutter-sm">
            <Landmark className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
            <p className="font-body text-body-md text-muted">{COPY.holdGeneric}</p>
          </div>
          <div className="flex flex-col gap-gutter-xs border-t border-slate pt-gutter-sm">
            <span className="font-label text-label-sm text-accent-red">When the maker is paid (from this sample’s terms)</span>
            <p className="font-body text-body-md text-muted">{RELEASE_SENTENCE}</p>
          </div>
        </Card>

        <Card className="flex flex-col gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <Store className="w-5 h-5 text-accent-red" aria-hidden="true" />
            <h2 className="font-title text-title-md text-cloud">Who makes it</h2>
          </div>
          <p className="font-body text-body-md text-cloud">
            {SAMPLE.maker} · {SAMPLE.city}
          </p>
          <p className="font-body text-body-md text-muted">
            A live batch page also shows the maker’s legal name and address, GSTIN if registered, FSSAI number for
            food, customer-care contact and grievance officer. Verification badges appear only for checks HunchLabs
            has actually verified.
          </p>
        </Card>
      </div>
    </div>
  );
}

function MakerView() {
  const conversion = ((SAMPLE.buyers / SAMPLE.pageViews) * 100).toFixed(1);
  const funnel = [
    { label: 'Batch page views', value: SAMPLE.pageViews.toLocaleString('en-IN'), note: 'Visits only' },
    { label: 'Checkouts started', value: SAMPLE.checkoutsStarted.toLocaleString('en-IN'), note: 'Chose a pack' },
    { label: 'Paid pre-orders', value: SAMPLE.buyers.toLocaleString('en-IN'), note: `${conversion}% of views` },
    { label: 'Packs pre-ordered', value: `About ${SAMPLE.packs}`, note: `of ${example.units} needed` },
  ] as const;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <Card className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-lg text-cloud">From views to paid pre-orders</h2>
          <DemoDataBadge label="Illustrative" />
        </div>
        <ol className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
          {funnel.map((step, index) => (
            <li
              key={step.label}
              className={`rounded-sm bg-obsidian border p-gutter-md flex flex-col gap-gutter-xs ${
                index === 2 ? 'border-accent-red/60' : 'border-slate'
              }`}
            >
              <span className={`font-label text-label-sm ${index === 2 ? 'text-accent-red' : 'text-muted'}`}>
                {step.label}
              </span>
              <span className="font-headline text-headline-md text-cloud tabular-nums">{step.value}</span>
              <span className="font-label text-label-sm text-muted tabular-nums">{step.note}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <Card className="flex flex-col gap-gutter-md">
          <h3 className="font-title text-title-md text-cloud">Where pre-orders came from</h3>
          <div className="flex flex-col gap-gutter-md">
            {CHANNELS.map((channel) => {
              const share = Math.round((channel.preorders / SAMPLE.buyers) * 100);
              return (
                <div key={channel.label}>
                  <div className="flex justify-between font-body text-body-md mb-1">
                    <span className="text-cloud">{channel.label}</span>
                    <span className="text-muted tabular-nums">
                      {channel.preorders} · {share}%
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate overflow-hidden" aria-hidden="true">
                    <div className="h-full bg-muted rounded-full" style={{ width: `${share}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="font-label text-label-sm text-muted">
            Every share link is tagged by channel, so you can see which posts worked.
          </p>
        </Card>

        <Card variant="elevated" redEdge className="flex flex-col gap-gutter-sm">
          <h3 className="font-title text-title-md text-cloud">When the goal is met</h3>
          <p className="font-body text-body-md text-muted">
            {`The maker can draw up to ${formatInr(example.advanceRupees)} (${pct(DEFAULT_RELEASE.advanceMaxBps)} of the ${formatInr(example.goalRupees)} goal) to pay the co-packer, against a verified supplier order. The rest is paid when the batch ships (${pct(DEFAULT_RELEASE.dispatchBps)}) and after the delivery window (${pct(DEFAULT_RELEASE.holdbackBps)}).`}
          </p>
          <p className="font-body text-body-md text-muted">
            If the goal isn’t met by {SAMPLE.cutoff}, nothing is made, every buyer gets an automatic refund, and
            the maker pays nothing.
          </p>
          <CtaLink href="/pricing#calculator" variant="text">
            Estimate fees and payouts →
          </CtaLink>
        </Card>
      </div>
    </div>
  );
}

function UpdatesView() {
  const updates = [
    {
      date: '10 Feb 2027',
      title: 'Interest list opened',
      body: `${SAMPLE.interested} people registered interest before the batch opened. Interest is not a pre-order and never counts toward the goal.`,
    },
    {
      date: '24 Feb 2027',
      title: 'Batch opened for pre-orders',
      body: `Pre-orders open until ${SAMPLE.cutoff}. The terms on this page are locked for every buyer.`,
    },
    {
      date: '2 Mar 2027',
      title: 'Maker update: packaging proof approved',
      body: 'The pouch artwork is final. Photos of the first sample run will be posted here.',
    },
  ] as const;

  return (
    <Card className="flex flex-col gap-gutter-md">
      <h2 className="font-title text-title-lg text-cloud">Batch updates</h2>
      <ol className="flex flex-col gap-gutter-md border-l border-slate pl-gutter-md">
        {updates.map((update) => (
          <li key={update.title} className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-muted tabular-nums">{update.date} (sample)</span>
            <span className="font-title text-title-md text-cloud">{update.title}</span>
            <span className="font-body text-body-md text-muted">{update.body}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default function ExamplesPage() {
  return (
    <>
      <TrackPageView pageType="guide" pageId="examples" />

      {/* HEADER: the rule sits above the fold */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm px-gutter-md md:px-gutter-xl border-b border-slate">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-md">
            <DemoDataBadge label="Illustrative sample batch: not a live listing" />
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud text-balance">
              {SAMPLE.product}: first batch
            </h1>
            <p className="font-body text-body-lg text-muted">{COPY.buyerStrapline}</p>
            <Card variant="glass" redEdge className="flex flex-col gap-gutter-sm">
              <p className="font-title text-title-md text-cloud">
                This batch is made only if pre-orders reach the {formatInr(example.goalRupees)} goal by {SAMPLE.cutoff}.
              </p>
              <p className="flex items-start gap-gutter-sm font-body text-body-md text-muted">
                <RotateCcw className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  If the batch goal isn’t met by {SAMPLE.cutoff}, every buyer gets an automatic full refund to their
                  original payment method.
                </span>
              </p>
              <p className="font-label text-label-sm text-muted">{COPY.batchTermsNote}</p>
            </Card>
          </div>
          <div className="lg:col-span-5">
            <div className="relative rounded-lg overflow-hidden border border-slate bg-carbon red-edge-top">
              <img
                src="/images/cat_food_snacks.jpg"
                alt="Snack pouch on a dark stone surface, standing in for the sample product"
                className="w-full h-auto object-cover aspect-[4/3]"
              />
              <span className="absolute bottom-3 left-3 rounded-full bg-obsidian/85 border border-slate px-2.5 py-0.5 font-label text-label-sm text-muted">
                Illustrative image: final product may vary
              </span>
            </div>
            <div className="flex flex-wrap gap-gutter-xs pt-gutter-sm">
              <Badge tone="neutral">{example.units} packs × {formatInr(example.unitPriceRupees)}</Badge>
              <Badge tone="neutral">{SAMPLE.city}</Badge>
              <Badge tone="neutral">Shelf-stable snack</Badge>
            </div>
          </div>
        </div>
      </section>

      <section className="py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto">
          <SampleBatchTabs
            panels={[
              { id: 'buyer', label: 'What buyers see', content: <BuyerView /> },
              { id: 'maker', label: 'What the maker sees', content: <MakerView /> },
              { id: 'updates', label: 'Updates', content: <UpdatesView /> },
            ]}
          />
        </div>
      </section>

      <Section tinted labelledBy="examples-cta-heading">
        <Card variant="glass" redEdge className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h2 id="examples-cta-heading" className="font-title text-title-lg text-cloud">
              Want a page like this for your first batch?
            </h2>
            <p className="font-body text-body-md text-muted">{COPY.pricingLine}</p>
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            <CtaLink href="/waitlist">{COPY.prelaunchCta}</CtaLink>
            <CtaLink href="/how-it-works" variant="secondary">
              How it works
            </CtaLink>
          </div>
        </Card>
      </Section>
    </>
  );
}
