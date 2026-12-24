import type { Metadata } from 'next';
import {
  BellRing,
  ClipboardList,
  LineChart,
  QrCode,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import { Badge, Card } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { CtaLink, Section, SectionHeader } from '../_components/marketing-ui';
import { COPY, EXAMPLES, formatInr, pageMetadata } from '../_lib/site';
import { type Stage, StageExplorer } from './_components/stage-explorer';

export const metadata: Metadata = pageMetadata({
  title: 'How all-or-nothing pre-orders work',
  description:
    "Set a batch goal, share one pre-order link, and start production only when the goal is met. If it isn't, every buyer gets an automatic refund.",
  path: '/how-it-works',
});

const example = EXAMPLES.firstBatch;

const STAGES: ReadonlyArray<Stage> = [
  {
    id: 1,
    title: 'Plan your batch goal',
    shortDesc: 'Work out the smallest batch your supplier will make, and what it costs.',
    detailTitle: 'A goal that covers your supplier’s minimum order',
    detailBody: `Your batch goal is the amount of pre-orders, in rupees, you need before you start production. It should cover at least your supplier’s minimum order × unit cost, and be reachable from people who already buy from you. For example, ${example.units} packs × ${formatInr(example.unitPriceRupees)} = a ${formatInr(example.goalRupees)} goal. Opening an interest list for a week or two first tells you whether the goal is realistic.`,
    output: 'A batch goal in rupees, with units as a helper',
  },
  {
    id: 2,
    title: 'Set up your pre-order page',
    shortDesc: 'Pre-order price, tiers, delivery areas and ships-by dates.',
    detailTitle: 'Clear terms, locked before anyone pays',
    detailBody:
      'Add your product, the pre-order price (including delivery, shown in the first price buyers see), tiers with real limits, the PIN codes you deliver to and your ships-by window. HunchLabs reviews every batch before it goes live, and the terms are locked once buyers can pay.',
    output: 'Batch terms buyers see before paying',
  },
  {
    id: 3,
    title: 'Share it with your customers',
    shortDesc: 'One link for WhatsApp and Instagram, plus a QR code for your stall.',
    detailTitle: 'Your customers, your channels',
    detailBody: `${COPY.noBuyerNetwork} Each link is tagged by channel, so you can see which posts and stalls brought pre-orders. HunchLabs doesn’t sell you an audience: your first buyers come from the people who already follow you.`,
    output: 'Share links, QR code and a live progress bar',
  },
  {
    id: 4,
    title: 'Goal met, or everyone gets a refund',
    shortDesc: 'It is all-or-nothing at the cutoff.',
    detailTitle: 'Real progress, decided at the cutoff',
    detailBody:
      'Progress counts only paid, non-cancelled pre-orders. If the goal is met by the cutoff, the batch is confirmed and you start production. If it isn’t, every buyer gets an automatic full refund to their original payment method, and you pay nothing.',
    output: 'A confirmed batch, or automatic refunds',
  },
  {
    id: 5,
    title: 'Make it and ship together',
    shortDesc: 'Pay your supplier, produce the batch, dispatch every order.',
    detailTitle: 'Cash before cost, then payouts as you ship',
    detailBody: `${COPY.cashBeforeCostGeneric} The batch ships together inside the ships-by window on its page, and buyers get dispatch and tracking updates.`,
    output: 'A dispatch list, and payouts as you ship',
  },
];

const DELIVERABLES = [
  {
    icon: Smartphone,
    title: 'A pre-order page that works on phones',
    desc: 'UPI-first checkout with phone OTP. The refund rule sits above the fold.',
  },
  {
    icon: QrCode,
    title: 'Share links and a QR code',
    desc: 'Channel-tagged links for WhatsApp, Instagram and email, and a QR code for stalls and flea markets.',
  },
  {
    icon: LineChart,
    title: 'Progress from real orders',
    desc: 'The bar counts paid, non-cancelled pre-orders only, with an “updated” time. No fake counters.',
  },
  {
    icon: RotateCcw,
    title: 'Refunds without manual work',
    desc: 'If the goal isn’t met, every buyer gets an automatic refund. You don’t chase UPI transfers.',
  },
  {
    icon: ClipboardList,
    title: 'One dispatch list',
    desc: 'Every confirmed order in one list, grouped for a single production and dispatch run.',
  },
  {
    icon: BellRing,
    title: 'Buyer updates',
    desc: 'Order, goal-met, dispatch and delay updates go to buyers by email and WhatsApp (with their opt-in).',
  },
] as const;

export default function HowItWorksPage() {
  return (
    <>
      <TrackPageView pageType="guide" pageId="how-it-works" />

      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm md:pb-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              How {COPY.categoryName} work
            </Badge>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud text-balance">
              Sell the batch first. Make it once the goal is met.
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose text-pretty">{COPY.heroSub}</p>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <CtaLink href="/waitlist">{COPY.prelaunchCta}</CtaLink>
              <CtaLink href="/examples" variant="secondary">
                {COPY.secondaryCta}
              </CtaLink>
            </div>
          </div>

          <Card variant="glass" redEdge className="lg:col-span-5 flex flex-col gap-gutter-md">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">The one rule</span>
            <p className="font-title text-title-lg text-cloud">
              A batch is made only if pre-orders reach its goal by the cutoff.
            </p>
            <ul className="flex flex-col gap-gutter-sm font-body text-body-md text-muted">
              <li>
                <span className="text-cloud">Goal met:</span> the batch is confirmed, produced and shipped together.
              </li>
              <li>
                <span className="text-cloud">Goal not met:</span> {COPY.refundMethodGeneric.toLowerCase()}
              </li>
            </ul>
            <p className="font-label text-label-sm text-muted">{COPY.batchTermsNote}</p>
          </Card>
        </div>
      </section>

      {/* STAGES */}
      <Section tinted labelledBy="stages-heading">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
          <SectionHeader id="stages-heading" eyebrow="Five steps" title="From batch goal to batch dispatch" />
          <p className="font-body text-body-md text-muted">Select a step to read what happens.</p>
        </div>
        <StageExplorer stages={STAGES} />
      </Section>

      {/* WHAT YOU GET */}
      <Section labelledBy="deliverables-heading" id="what-you-get">
        <SectionHeader
          id="deliverables-heading"
          eyebrow="What you get"
          title="Everything a first batch needs, nothing it doesn’t"
          intro={COPY.pricingLine}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {DELIVERABLES.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="h-full flex flex-col gap-gutter-sm">
                <Icon className="w-5 h-5 text-accent-red" aria-hidden="true" />
                <h3 className="font-title text-title-md text-cloud">{item.title}</h3>
                <p className="font-body text-body-md text-muted">{item.desc}</p>
              </Card>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          <CtaLink href="/pricing" variant="secondary">
            See pricing
          </CtaLink>
          <CtaLink href="/methodology" variant="text">
            How refunds work →
          </CtaLink>
        </div>
      </Section>
    </>
  );
}
