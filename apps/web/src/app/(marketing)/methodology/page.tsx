import type { Metadata } from 'next';
import { BadgeCheck, CalendarCheck, Gauge, Landmark, ShieldCheck, Target } from 'lucide-react';
import { Badge, Card } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { CtaLink, Section, SectionHeader } from '../_components/marketing-ui';
import { COPY, DEFAULT_RELEASE, formatInr, pageMetadata, pct } from '../_lib/site';

export const metadata: Metadata = pageMetadata({
  title: 'How refunds work',
  description:
    "A batch is made only if pre-orders reach its goal by the cutoff. If not, every buyer gets an automatic full refund. Here's where the money sits and how it's released.",
  path: '/methodology',
});

/** The buyer trust story, in the order every buyer-facing surface uses (Plan 03 §3.3). */
const TRUST_STORY = [
  {
    icon: Target,
    title: '1. The rule',
    lead: 'A batch is made only if pre-orders reach its goal by the cutoff.',
    body: [
      `If the goal isn’t met, the batch isn’t made. ${COPY.refundMethodGeneric} You don’t have to ask for it.`,
      'The goal is counted in rupees of paid pre-orders, so a batch can’t be pushed over the line by sign-ups or unpaid reservations.',
    ],
  },
  {
    icon: Landmark,
    title: '2. Where the money sits',
    lead: COPY.holdGeneric,
    body: [
      'HunchLabs never keeps buyer payments in its own bank account. The payment partner releases money to the maker only under the batch’s published terms.',
    ],
  },
  {
    icon: BadgeCheck,
    title: '3. Who the maker is',
    lead: 'Every batch page shows who is selling to you.',
    body: [
      'You see the maker’s legal name and address, GSTIN if registered, FSSAI number for food, a customer-care contact and a grievance officer.',
      'Verification badges (business, bank account, GSTIN, FSSAI) appear only when HunchLabs has actually verified them. Past batches show how many shipped on time.',
    ],
  },
  {
    icon: CalendarCheck,
    title: '4. When it ships',
    lead: COPY.dispatchGeneric,
    body: [
      'A batch ships together inside its ships-by window. If it hasn’t shipped by the deadline on its page, you can get a full refund.',
      'If a maker needs more time, you’re told the new date and can choose to wait or take a refund.',
    ],
  },
  {
    icon: Gauge,
    title: '5. Real numbers only',
    lead: 'Progress comes from the payment ledger, never from a marketing counter.',
    body: [
      'The bar counts paid, non-cancelled pre-orders and shows when it was last updated. It appears once a batch reaches 10% of its goal or 10 buyers.',
      'Interest-list sign-ups are labelled “interested” and are never shown next to the progress bar or counted toward the goal. Countdowns use the real cutoff, and “left” counts are real.',
    ],
  },
] as const;

export default function MethodologyPage() {
  return (
    <>
      <TrackPageView pageType="guide" pageId="methodology" />

      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              How refunds work
            </Badge>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-4xl text-balance">
              Made if it fills. A full refund if it doesn’t.
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose">
              Every batch on HunchLabs follows the same rule, and every batch page shows its own terms before you pay:
              the goal, the cutoff, the ships-by dates and when the maker is paid.
            </p>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <CtaLink href="/examples">{COPY.secondaryCta}</CtaLink>
              <CtaLink href="/for-buyers" variant="secondary">
                How pre-orders work for buyers
              </CtaLink>
            </div>
          </div>
          <Card variant="glass" redEdge className="lg:col-span-5 flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">In one line</span>
            <p className="font-title text-title-lg text-cloud">{COPY.refundGeneric}</p>
            <p className="font-body text-body-md text-muted">{COPY.batchTermsNote}</p>
          </Card>
        </div>
      </section>

      {/* TRUST STORY */}
      <Section tinted labelledBy="trust-story-heading">
        <SectionHeader
          id="trust-story-heading"
          eyebrow="What protects a buyer"
          title="Five things you can check on every batch page"
        />
        <ol className="flex flex-col gap-gutter-md">
          {TRUST_STORY.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title}>
                <Card className="grid grid-cols-1 md:grid-cols-12 gap-gutter-md">
                  <div className="md:col-span-4 flex items-start gap-gutter-sm">
                    <Icon className="w-6 h-6 text-accent-red shrink-0" aria-hidden="true" />
                    <h3 className="font-title text-title-lg text-cloud">{item.title}</h3>
                  </div>
                  <div className="md:col-span-8 flex flex-col gap-gutter-xs">
                    <p className="font-body text-body-lg text-cloud">{item.lead}</p>
                    {item.body.map((paragraph) => (
                      <p key={paragraph} className="font-body text-body-md text-muted">
                        {paragraph}
                      </p>
                    ))}
                  </div>
                </Card>
              </li>
            );
          })}
        </ol>
      </Section>

      {/* RELEASE + BUYER PROTECTION */}
      <Section labelledBy="release-heading">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
          <Card variant="elevated" redEdge className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              When the maker is paid
            </span>
            <h2 id="release-heading" className="font-title text-title-lg text-cloud">
              Released in parts, as the batch moves
            </h2>
            <p className="font-body text-body-md text-muted">
              {`For a first batch, the default is: when the goal is met, the maker can draw up to ${pct(DEFAULT_RELEASE.advanceMaxBps)} to pay their supplier against a verified order. ${pct(DEFAULT_RELEASE.dispatchBps)} is released when your order ships, and the last ${pct(DEFAULT_RELEASE.holdbackBps)} after the delivery window.`}
            </p>
            <p className="font-body text-body-md text-muted">
              Some batches release nothing until dispatch. The batch page always tells you which applies.
            </p>
          </Card>
          <Card className="flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <ShieldCheck className="w-6 h-6 text-accent-red" aria-hidden="true" />
              <h2 className="font-title text-title-lg text-cloud">HunchLabs Buyer Protection</h2>
            </div>
            <p className="font-body text-body-lg text-cloud">{COPY.buyerProtectionGeneric}</p>
            <p className="font-body text-body-md text-muted">
              {`If a maker draws an advance after the goal is met and then doesn’t ship, you get a full refund: the amount still held, plus Buyer Protection for the rest, up to ${formatInr(DEFAULT_RELEASE.buyerProtectionCapRupees)} per pre-order.`}
            </p>
            <p className="font-label text-label-sm text-muted">{COPY.buyerProtectionNote}</p>
          </Card>
        </div>
      </Section>

      {/* A PRE-ORDER IS A PURCHASE */}
      <Section tinted labelledBy="purchase-heading">
        <Card className="flex flex-col gap-gutter-sm max-w-3xl">
          <h2 id="purchase-heading" className="font-title text-title-lg text-cloud">
            A pre-order is a purchase
          </h2>
          <p className="font-body text-body-md text-muted">
            When you pre-order, you buy a product at the pre-order price for delivery later. You don’t own part of the
            batch, you don’t earn anything from its sales, and you’re never asked to pay more than the price on the
            page.
          </p>
          <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
            <CtaLink href="/faq" variant="secondary">
              Read the FAQ
            </CtaLink>
            <CtaLink href="/legal#grievance" variant="text">
              Raise a grievance →
            </CtaLink>
          </div>
        </Card>
      </Section>
    </>
  );
}
