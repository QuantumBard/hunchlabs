import Link from 'next/link';
import { Badge, Card } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';

const SIGNAL_LADDER = [
  { num: '01', label: 'Catalog views', tier: 'Interest only', highlight: false },
  { num: '02', label: 'Saved shortlist', tier: 'Early interest', highlight: false },
  { num: '03', label: 'Waitlist inquiry', tier: 'Unfunded', highlight: false },
  { num: '04', label: 'Verified pre-order', tier: 'Escrow locked', highlight: true },
  { num: '05', label: 'Batch Capital 100%', tier: 'Batch funded', highlight: true },
  { num: '06', label: 'Whole-order dispatch', tier: 'Fulfilment', highlight: true },
  { num: '07', label: 'Batch #2 reorder', tier: 'Post-dispatch', highlight: true },
];

export default function MethodologyPage() {
  return (
    <MarketingShell>
      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-lg">
          <Badge tone="neutral" dot className="self-start">
            Batch Capital &amp; dispatch integrity
          </Badge>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-4xl text-balance">
            Safe first batches start with backed pre-order value.
          </h1>
          <p className="font-body text-body-lg text-muted max-w-prose">
            We separate casual browsing from real financial backing. Every HunchLabs pre-order
            batch tracks verified buyer commitments, Assured Batch Capital milestones, whole-order
            dispatch rules, and buyer refund safeguards transparently.
          </p>
          <div className="flex flex-wrap items-center gap-gutter-md">
            <Link
              href="/examples"
              className="inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-3 font-label text-label-lg hover:bg-signal-red transition-colors duration-state-change"
            >
              View sample batch ledger
            </Link>
            <a
              href="#biases"
              className="inline-flex items-center justify-center rounded-full border border-slate bg-carbon/80 text-cloud px-gutter-lg py-3 font-label text-label-lg hover:border-muted transition-colors duration-state-change"
            >
              Read protection rules
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg pt-gutter-md">
            <div className="md:col-span-7 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-1 sm:grid-cols-2 items-center">
              <img
                src="/images/3d_security_vault.jpg"
                alt="3D metallic security shield and frosted verification badge"
                className="w-full h-48 sm:h-full object-cover"
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-accent-red">
                  Escrow &amp; fraud controls
                </span>
                <h2 className="font-title text-title-md text-cloud">
                  Every pre-order is verified before counting
                </h2>
                <p className="font-body text-body-md text-muted">
                  Duplicate reservations, unverified buyers, and bogus orders are excluded from your
                  Assured Batch Capital total.
                </p>
              </div>
            </div>
            <div className="md:col-span-5 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden grid grid-cols-1 sm:grid-cols-2 items-center">
              <img
                src="/images/3d_audience_nodes.jpg"
                alt="3D connected obsidian spheres and signal red dispatch hub pin"
                className="w-full h-48 sm:h-full object-cover"
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-accent-red">Whole-order lock</span>
                <h2 className="font-title text-title-md text-cloud">Clear dispatch triggers</h2>
                <p className="font-body text-body-md text-muted">
                  Production starts only when your Batch Capital threshold hits 100%.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BATCH CAPITAL COMMITMENT LADDER */}
      <section className="border-t border-slate bg-carbon/40 py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-sm max-w-2xl">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Batch funding ladder
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
              Only escrow-backed pre-orders count toward Batch Capital
            </h2>
            <p className="font-body text-body-md text-muted">
              HunchLabs strictly distinguishes casual page views from verified pre-order value so
              sellers never start a first batch on hollow interest.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-gutter-md">
            {SIGNAL_LADDER.map((rung) => (
              <div
                key={rung.num}
                className={`rounded-md bg-carbon border p-gutter-md flex flex-col justify-between gap-gutter-sm ${
                  rung.highlight ? 'border-accent-red/50 red-edge-top' : 'border-slate'
                }`}
              >
                <div className="flex flex-col gap-gutter-xs">
                  <span
                    className={`font-label text-label-sm tabular-nums ${
                      rung.highlight ? 'text-accent-red' : 'text-muted'
                    }`}
                  >
                    {rung.num}
                  </span>
                  <h3 className="font-title text-title-md text-cloud">{rung.label}</h3>
                </div>
                <Badge tone={rung.highlight ? 'primary' : 'neutral'} className="self-start">
                  {rung.tier}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* BATCH PROTECTION & DISPATCH OPERATIONS */}
      <section id="biases" className="border-t border-slate py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-sm max-w-2xl">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Protection &amp; dispatch rules
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud">
              How every pre-order batch is protected &amp; dispatched
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">
            {[
              {
                title: 'Assured Batch Capital lock',
                body: 'Sellers set the exact INR pre-order value required to cover raw materials, packaging, and first-batch production before committing to vendors.',
              },
              {
                title: 'Whole-order dispatch zoning',
                body: 'Delivery eligibility and master-carton quotas keep shipping consolidated so the entire batch dispatches cleanly without per-unit losses.',
              },
              {
                title: 'Verified buyer commitments',
                body: 'OTP checks, deduplication, and payment-backed order verification prevent fake or inflated pre-order counts.',
              },
              {
                title: 'Disclosed buyer escrow terms',
                body: 'Buyers see the unit pre-order value, Batch Capital goal, dispatch window, and refund guarantee before confirming an order.',
              },
              {
                title: 'Privacy & order isolation',
                body: 'Buyer contact and delivery PII remain protected until the batch hits its capital goal and enters whole-order dispatch.',
              },
              {
                title: 'Shortfall refund safeguard',
                body: 'If a batch misses its Batch Capital target by the deadline, sellers avoid unbacked manufacturing and buyer holds settle back automatically.',
              },
            ].map((item) => (
              <Card key={item.title} className="flex flex-col gap-gutter-sm">
                <h3 className="font-title text-title-md text-cloud">{item.title}</h3>
                <p className="font-body text-body-md text-muted">{item.body}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
