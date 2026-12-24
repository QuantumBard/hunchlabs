import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowUpRight,
  BadgeCheck,
  CalendarCheck,
  CircleDollarSign,
  Landmark,
  MessageCircle,
  Package,
  RotateCcw,
  Share2,
  ShieldCheck,
  Target,
  Truck,
} from 'lucide-react';
import { Badge, Card, DemoDataBadge } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { JsonLd } from './_components/json-ld';
import { CtaLink, IllustrativeCaption, Section, SectionHeader } from './_components/marketing-ui';
import {
  CATEGORIES,
  COPY,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  EXAMPLES,
  PRICING,
  SITE_NAME,
  absoluteUrl,
  formatInr,
  pageMetadata,
} from './_lib/site';

export const metadata: Metadata = {
  ...pageMetadata({ title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, path: '/' }),
  title: { absolute: DEFAULT_TITLE },
};

const example = EXAMPLES.firstBatch;

/** Seller pillars of the message house (Plan 03 §3.2). */
const SELLER_PILLARS = [
  {
    icon: Package,
    title: 'No dead stock',
    body: 'Make only what is already sold. Your batch goal covers your supplier’s minimum order, so you never pay for a run nobody asked for.',
  },
  {
    icon: CircleDollarSign,
    title: 'Cash before cost, bounded',
    body: `${COPY.cashBeforeCostHeadline} ${COPY.cashBeforeCostFootnote}`,
  },
  {
    icon: BadgeCheck,
    title: 'Proof that persuades',
    body: 'A batch that met its goal shows co-packers, retailers and lenders that real customers paid for your product.',
  },
  {
    icon: MessageCircle,
    title: 'Looks professional, works on WhatsApp',
    body: 'One pre-order page with UPI checkout, automatic refunds and a dispatch list. Share it wherever your customers already are.',
  },
] as const;

const STEPS = [
  {
    icon: Target,
    title: 'Set a batch goal',
    body: 'Pick the smallest batch your supplier will make. Your goal is the amount of pre-orders, in rupees, you need before you start production.',
  },
  {
    icon: Share2,
    title: 'Share your pre-order page',
    body: `${COPY.noBuyerNetwork} One link for WhatsApp and Instagram, and a QR code for your stall.`,
  },
  {
    icon: Truck,
    title: 'Goal met: make it and ship together',
    body: 'If pre-orders reach the goal by the cutoff, the batch is confirmed and ships together. If not, every buyer gets an automatic refund.',
  },
] as const;

/** Buyer trust story, in the required order (Plan 03 §3.3). */
const TRUST_POINTS = [
  {
    icon: Target,
    title: 'The rule',
    body: `Each batch is made only if pre-orders reach its goal by the cutoff. ${COPY.refundGeneric}`,
  },
  { icon: Landmark, title: 'Where the money sits', body: COPY.holdGeneric },
  {
    icon: BadgeCheck,
    title: 'Who the maker is',
    body: 'Every batch page shows the maker’s legal details. Verification badges appear only for checks that are actually verified.',
  },
  { icon: CalendarCheck, title: 'When it ships', body: COPY.dispatchGeneric },
  {
    icon: ShieldCheck,
    title: 'Buyer Protection',
    body: `${COPY.buyerProtectionGeneric} ${COPY.buyerProtectionNote}`,
  },
] as const;

export default function HomePage() {
  return (
    <>
      <TrackPageView pageType="home" />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'Organization',
            name: SITE_NAME,
            url: absoluteUrl('/'),
            description: DEFAULT_DESCRIPTION,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: SITE_NAME,
            url: absoluteUrl('/'),
            inLanguage: 'en-IN',
          },
        ]}
      />

      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm md:pb-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              All-or-nothing pre-orders for Indian makers
            </Badge>

            <h1 className="font-display text-display-xl-mobile md:text-display-xl text-cloud text-balance">
              {COPY.heroH1}
            </h1>

            <p className="font-body text-body-lg text-muted max-w-prose text-pretty">{COPY.heroSub}</p>

            <div className="flex flex-wrap items-center gap-gutter-md">
              <CtaLink href="/waitlist">{COPY.prelaunchCta}</CtaLink>
              <CtaLink href="/examples" variant="secondary">
                {COPY.secondaryCta}
              </CtaLink>
              <CtaLink href="/waitlist?role=buyer" variant="text">
                Buying? Get first-batch alerts
              </CtaLink>
            </div>

            <p className="font-label text-label-sm text-muted max-w-prose">{COPY.pricingLine}</p>
          </div>

          {/* Example first batch: if / then, no fake progress */}
          <div className="lg:col-span-5">
            <Card variant="glass" redEdge className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-title text-title-md text-cloud">A realistic first batch</span>
                <DemoDataBadge label={example.label} />
              </div>

              <div className="rounded-sm bg-obsidian/80 border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-muted">Batch goal</span>
                <span className="font-headline text-headline-md text-cloud tabular-nums">
                  {formatInr(example.goalRupees)}
                </span>
                <span className="font-label text-label-sm text-muted tabular-nums">
                  About {example.units} packs × {formatInr(example.unitPriceRupees)} pre-order price
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <div className="rounded-sm bg-obsidian/80 border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-accent-red">Goal met by the cutoff</span>
                  <span className="font-body text-body-md text-cloud">
                    Up to {formatInr(example.advanceRupees)} to pay your supplier, against a verified order.
                  </span>
                  <span className="font-label text-label-sm text-muted">The rest is paid when you ship.</span>
                </div>
                <div className="rounded-sm bg-obsidian/80 border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-muted">Goal not met</span>
                  <span className="font-body text-body-md text-cloud">
                    Nothing is made. Every buyer gets an automatic refund.
                  </span>
                  <span className="font-label text-label-sm text-muted">You pay HunchLabs nothing.</span>
                </div>
              </div>

              <Link href="/examples" className="font-label text-label-sm text-accent-red hover:underline self-start">
                See this example as a batch page →
              </Link>
            </Card>
          </div>
        </div>
      </section>

      {/* SELLER PILLARS */}
      <Section tinted labelledBy="why-heading">
        <SectionHeader
          id="why-heading"
          eyebrow="Why makers use it"
          title="Your first production order, sold before you place it"
          intro="Makers who already have people asking “when can I buy it?” use HunchLabs to turn that interest into paid pre-orders, and only then commit to a supplier."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          {SELLER_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Card key={pillar.title} variant="elevated" redEdge className="flex flex-col gap-gutter-sm">
                <Icon className="w-6 h-6 text-accent-red" aria-hidden="true" />
                <h3 className="font-title text-title-lg text-cloud">{pillar.title}</h3>
                <p className="font-body text-body-md text-muted">{pillar.body}</p>
              </Card>
            );
          })}
        </div>
      </Section>

      {/* HOW IT WORKS */}
      <Section labelledBy="how-heading">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
          <SectionHeader
            id="how-heading"
            eyebrow="How it works"
            title="Three steps, one rule: all or nothing"
          />
          <Link href="/how-it-works" className="font-label text-label-lg text-accent-red hover:text-cloud shrink-0">
            The full walkthrough →
          </Link>
        </div>
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title}>
                <Card className="h-full flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between">
                    <Icon className="w-6 h-6 text-accent-red" aria-hidden="true" />
                    <span className="font-label text-label-sm text-muted tabular-nums">Step {index + 1}</span>
                  </div>
                  <h3 className="font-title text-title-lg text-cloud">{step.title}</h3>
                  <p className="font-body text-body-md text-muted">{step.body}</p>
                </Card>
              </li>
            );
          })}
        </ol>
      </Section>

      {/* TRUST STRIP */}
      <Section tinted labelledBy="trust-heading">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
          <SectionHeader
            id="trust-heading"
            eyebrow="What buyers see before they pay"
            title="Trust your customers can check"
            intro={COPY.batchTermsNote}
          />
          <Link href="/methodology" className="font-label text-label-lg text-accent-red hover:text-cloud shrink-0">
            How refunds work →
          </Link>
        </div>
        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-md">
          {TRUST_POINTS.map((point, index) => {
            const Icon = point.icon;
            return (
              <li key={point.title}>
                <Card className="h-full flex flex-col gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <Icon className="w-5 h-5 text-accent-red" aria-hidden="true" />
                    <span className="font-label text-label-sm text-muted tabular-nums">{index + 1}</span>
                  </div>
                  <h3 className="font-title text-title-md text-cloud">{point.title}</h3>
                  <p className="font-body text-body-md text-muted">{point.body}</p>
                </Card>
              </li>
            );
          })}
        </ol>
      </Section>

      {/* CATEGORIES */}
      <Section labelledBy="categories-heading">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
          <SectionHeader
            id="categories-heading"
            eyebrow="Categories"
            title="Starting with shelf-stable food and small apparel drops"
            intro="Buyers wait for the batch to be made, so we start with products that travel well and keep."
          />
          <Link href="/use-cases" className="font-label text-label-lg text-accent-red hover:text-cloud shrink-0">
            All categories →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          {CATEGORIES.map((category) => (
            <Link
              key={category.id}
              href={`/use-cases#${category.id}`}
              className="group rounded-md bg-carbon border border-slate overflow-hidden flex flex-col transition-all duration-state-change hover:-translate-y-0.5 hover:border-accent-red/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
            >
              <div className="relative">
                <img src={category.image} alt="" className="w-full h-40 object-cover" />
                <IllustrativeCaption />
              </div>
              <div className="p-gutter-lg flex flex-col gap-gutter-sm flex-1">
                <Badge tone={category.availability === 'pilot' ? 'primary' : 'neutral'} className="self-start">
                  {category.availabilityLabel}
                </Badge>
                <div className="flex items-start justify-between gap-gutter-sm">
                  <h3 className="font-title text-title-md text-cloud">{category.title}</h3>
                  <ArrowUpRight
                    className="w-5 h-5 shrink-0 text-muted group-hover:text-accent-red transition-colors"
                    aria-hidden="true"
                  />
                </div>
                <p className="font-body text-body-md text-muted">{category.examples}</p>
              </div>
            </Link>
          ))}
        </div>
      </Section>

      {/* PRICING TEASER */}
      <Section tinted labelledBy="pricing-heading">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7">
            <SectionHeader
              id="pricing-heading"
              eyebrow="Pricing"
              title={COPY.pricingLine}
              intro={COPY.pricingDetail}
            />
          </div>
          <Card variant="elevated" redEdge className="lg:col-span-5 flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Founding Makers</span>
            <p className="font-title text-title-lg text-cloud">
              The first {PRICING.foundingMakerCount} Founding Makers pay 0% on their first batch.
            </p>
            <p className="font-body text-body-md text-muted">
              The next {PRICING.founding50Count} pay 0% on their first {formatInr(PRICING.founding50WaiverRupees)} of
              dispatched orders.
            </p>
            <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
              <CtaLink href="/pricing" variant="secondary">
                See pricing
              </CtaLink>
              <CtaLink href="/waitlist">Join the waitlist</CtaLink>
            </div>
          </Card>
        </div>
      </Section>

      {/* BUYERS */}
      <Section labelledBy="buyers-heading">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-8">
            <SectionHeader
              id="buyers-heading"
              eyebrow="For buyers"
              title={COPY.buyerStrapline}
              intro="Get new small-batch products first, at the pre-order price, from makers you follow. If a batch isn’t made, you get every rupee back automatically."
            />
          </div>
          <div className="lg:col-span-4 flex flex-wrap lg:flex-col gap-gutter-sm lg:items-stretch">
            <CtaLink href="/waitlist?role=buyer">Get first-batch alerts</CtaLink>
            <CtaLink href="/for-buyers" variant="secondary">
              How pre-orders work for buyers
            </CtaLink>
          </div>
        </div>
      </Section>

      {/* CLOSING CTA */}
      <Section tinted labelledBy="cta-heading">
        <Card variant="glass" redEdge className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs max-w-2xl">
            <h2 id="cta-heading" className="font-title text-title-lg text-cloud">
              We’re opening HunchLabs to makers in small cohorts.
            </h2>
            <p className="font-body text-body-md text-muted">
              Join the waitlist with your product and planned batch month. You’ll see your real place in the
              queue, and we’ll invite you when your cohort opens.
            </p>
          </div>
          <div className="flex flex-wrap gap-gutter-sm shrink-0">
            <CtaLink href="/waitlist">{COPY.prelaunchCta}</CtaLink>
            <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-muted">
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              {COPY.refundGeneric}
            </span>
          </div>
        </Card>
      </Section>
    </>
  );
}
