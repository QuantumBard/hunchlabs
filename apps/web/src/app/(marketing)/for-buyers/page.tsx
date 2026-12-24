import type { Metadata } from 'next';
import { BadgeCheck, CalendarCheck, Gauge, Landmark, PackageCheck, Target } from 'lucide-react';
import { Badge, Card } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { CtaLink, Section, SectionHeader } from '../_components/marketing-ui';
import { COPY, pageMetadata } from '../_lib/site';

export const metadata: Metadata = pageMetadata({
  title: 'How pre-orders work for buyers',
  description: `${COPY.buyerStrapline} Get new small-batch products first, at the pre-order price, from makers you follow.`,
  path: '/for-buyers',
});

/** Buyer trust story, in order (Plan 03 §3.3). Generic copy only; batch pages show the numbers. */
const TRUST_STORY = [
  {
    icon: Target,
    title: 'The rule',
    body: `A batch is made only if pre-orders reach its goal by the cutoff. ${COPY.refundMethodGeneric}`,
  },
  { icon: Landmark, title: 'Where the money sits', body: COPY.holdGeneric },
  {
    icon: BadgeCheck,
    title: 'Who the maker is',
    body: 'Every batch page shows the maker’s legal details and contact. Badges appear only for checks HunchLabs has verified.',
  },
  {
    icon: CalendarCheck,
    title: 'When it ships',
    body: `${COPY.dispatchGeneric} If it hasn’t shipped by the deadline on the page, you can get a full refund.`,
  },
  {
    icon: Gauge,
    title: 'Real numbers only',
    body: 'Progress counts paid, non-cancelled pre-orders only. Interest sign-ups are never counted, and there are no fake timers.',
  },
] as const;

const AFTER_YOU_PREORDER = [
  {
    title: 'You pre-order',
    body: 'Choose a pack and pay. The total you see before paying already includes GST and delivery, with no fee added.',
  },
  {
    title: 'The batch fills, or it doesn’t',
    body: 'At the cutoff, either the goal is met and the batch is confirmed, or every buyer gets an automatic refund.',
  },
  {
    title: 'It’s made and ships together',
    body: 'The maker posts updates as the batch is made, and you’re told when your order is dispatched.',
  },
] as const;

export default function ForBuyersPage() {
  return (
    <>
      <TrackPageView pageType="guide" pageId="for-buyers" />

      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              For buyers
            </Badge>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud text-balance">
              {COPY.buyerStrapline}
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose">
              {`Get new small-batch products first, at the pre-order price, from makers you follow. The batch is made only if enough people pre-order. ${COPY.refundGeneric}`}
            </p>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <CtaLink href="/waitlist?role=buyer">Get first-batch alerts</CtaLink>
              <CtaLink href="/examples" variant="secondary">
                {COPY.secondaryCta}
              </CtaLink>
            </div>
          </div>
          <Card variant="glass" redEdge className="lg:col-span-5 flex flex-col gap-gutter-sm">
            <PackageCheck className="w-6 h-6 text-accent-red" aria-hidden="true" />
            <p className="font-title text-title-lg text-cloud">No fee for buyers.</p>
            <p className="font-body text-body-md text-muted">
              You pay the price on the batch page, including delivery. Nothing is added at checkout, and nothing is
              pre-ticked.
            </p>
          </Card>
        </div>
      </section>

      {/* TRUST STORY */}
      <Section tinted labelledBy="buyer-trust-heading">
        <SectionHeader
          id="buyer-trust-heading"
          eyebrow="Before you pay"
          title="What every batch page tells you"
          intro={COPY.batchTermsNote}
        />
        <ol className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-gutter-md">
          {TRUST_STORY.map((item, index) => {
            const Icon = item.icon;
            return (
              <li key={item.title}>
                <Card className="h-full flex flex-col gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <Icon className="w-5 h-5 text-accent-red" aria-hidden="true" />
                    <span className="font-label text-label-sm text-muted tabular-nums">{index + 1}</span>
                  </div>
                  <h3 className="font-title text-title-md text-cloud">{item.title}</h3>
                  <p className="font-body text-body-md text-muted">{item.body}</p>
                </Card>
              </li>
            );
          })}
        </ol>
        <Card variant="elevated" redEdge className="flex flex-col gap-gutter-xs max-w-3xl">
          <h3 className="font-title text-title-md text-cloud">HunchLabs Buyer Protection</h3>
          <p className="font-body text-body-md text-muted">
            {COPY.buyerProtectionGeneric} {COPY.buyerProtectionNote}
          </p>
        </Card>
      </Section>

      {/* AFTER YOU PRE-ORDER */}
      <Section labelledBy="after-heading">
        <SectionHeader id="after-heading" eyebrow="After you pre-order" title="Three things happen" />
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
          {AFTER_YOU_PREORDER.map((step, index) => (
            <li key={step.title}>
              <Card className="h-full flex flex-col gap-gutter-sm">
                <span className="font-label text-label-sm text-accent-red tabular-nums">Step {index + 1}</span>
                <h3 className="font-title text-title-lg text-cloud">{step.title}</h3>
                <p className="font-body text-body-md text-muted">{step.body}</p>
              </Card>
            </li>
          ))}
        </ol>
      </Section>

      {/* CTA */}
      <Section tinted labelledBy="buyer-cta-heading">
        <Card variant="glass" redEdge className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs max-w-2xl">
            <h2 id="buyer-cta-heading" className="font-title text-title-lg text-cloud">
              Hear about first batches near you
            </h2>
            <p className="font-body text-body-md text-muted">
              Join the buyer list and we’ll tell you when first batches open. We only message you on the channels you
              agree to, and you can stop any time.
            </p>
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            <CtaLink href="/waitlist?role=buyer">Get first-batch alerts</CtaLink>
            <CtaLink href="/methodology" variant="secondary">
              How refunds work
            </CtaLink>
          </div>
        </Card>
      </Section>
    </>
  );
}
