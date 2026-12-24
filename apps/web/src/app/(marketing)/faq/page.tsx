import type { Metadata } from 'next';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { AccordionGroup, Card } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { JsonLd } from '../_components/json-ld';
import { CtaLink } from '../_components/marketing-ui';
import { CATEGORIES, COPY, DEFAULT_RELEASE, PRICING, SUPPORT_CONTACT, formatInr, pageMetadata, pct } from '../_lib/site';

export const metadata: Metadata = pageMetadata({
  title: 'FAQ',
  description: 'Answers for makers and buyers: fees, refunds, payouts, GST and which products you can pre-sell.',
  path: '/faq',
});

interface FaqItem {
  id: string;
  title: string;
  /** Plain text: rendered as-is and reused verbatim in the FAQPage JSON-LD. */
  content: string;
}

const [foodCategory, apparelCategory] = CATEGORIES.filter((category) => category.availability === 'pilot');
const openCategories = `${foodCategory?.title.toLowerCase() ?? 'shelf-stable packaged food'}, plus a small number of ${apparelCategory?.title.toLowerCase() ?? 'apparel'} drops`;

const FAQ_GROUPS: ReadonlyArray<{ heading: string; items: ReadonlyArray<FaqItem> }> = [
  {
    heading: 'For makers',
    items: [
      {
        id: 'maker-what',
        title: 'What does HunchLabs do?',
        content: `HunchLabs runs ${COPY.categoryName} for Indian makers. You set a batch goal, share your pre-order page on WhatsApp and Instagram, and start production only when the goal is met. If it isn't met by the cutoff, every buyer gets an automatic full refund.`,
      },
      {
        id: 'maker-cost',
        title: 'How much does it cost?',
        content: `${COPY.pricingLine} ${COPY.pricingDetail} The first ${PRICING.foundingMakerCount} Founding Makers pay 0% on their first batch.`,
      },
      {
        id: 'maker-paid',
        title: 'When do I get paid?',
        content: `${COPY.cashBeforeCostGeneric} For a first batch, the default is up to ${pct(DEFAULT_RELEASE.advanceMaxBps)} when the goal is met (against a verified supplier order), ${pct(DEFAULT_RELEASE.dispatchBps)} when you dispatch and ${pct(DEFAULT_RELEASE.holdbackBps)} after the delivery window. Your batch page shows your exact terms.`,
      },
      {
        id: 'maker-buyers',
        title: 'Do you bring buyers to my batch?',
        content: `Not yet. ${COPY.noBuyerNetwork} Your first buyers come from your own WhatsApp, Instagram and stalls, and every share link is tagged so you can see which channel worked.`,
      },
      {
        id: 'maker-categories',
        title: 'Which products can I pre-sell?',
        content: `The pilot is open to ${openCategories}. Home & lifestyle (non-electrical) opens at public beta, and personal care comes later, not before Q2 2027. Electronics, B2B supply, services and perishable food aren't offered in 2027.`,
      },
      {
        id: 'maker-size',
        title: 'How big should my first batch be?',
        content:
          'Start with the smallest batch your supplier will make. Your goal should cover at least your supplier’s minimum order × unit cost, and be reachable from people who already buy from you. Opening an interest list for a week or two first is a good test.',
      },
    ],
  },
  {
    heading: 'For buyers',
    items: [
      {
        id: 'buyer-missed',
        title: "What happens if the batch goal isn't met?",
        content: `The batch isn't made. ${COPY.refundMethodGeneric} You don't need to ask for it.`,
      },
      {
        id: 'buyer-money',
        title: 'Where is my money while the batch fills?',
        content: COPY.holdGeneric,
      },
      {
        id: 'buyer-ships',
        title: 'When will my order ship?',
        content: `${COPY.dispatchGeneric} A batch ships together inside its ships-by window. If it hasn't shipped by the deadline on its page, you can get a full refund.`,
      },
      {
        id: 'buyer-protection',
        title: 'What is HunchLabs Buyer Protection?',
        content: `${COPY.buyerProtectionGeneric} If a maker draws an advance after the goal is met and then doesn't ship, you get a full refund: the amount still held, plus Buyer Protection for the rest, up to ${formatInr(DEFAULT_RELEASE.buyerProtectionCapRupees)} per pre-order. ${COPY.buyerProtectionNote}`,
      },
      {
        id: 'buyer-purchase',
        title: 'Am I buying a product, or backing the maker?',
        content:
          "You're buying a product. A pre-order is a purchase at the pre-order price, for delivery later. You don't own part of the batch and you don't earn anything from its sales.",
      },
    ],
  },
  {
    heading: 'Fees, GST and invoices',
    items: [
      {
        id: 'gst',
        title: 'How is GST charged?',
        content: `${COPY.gstLine} The batch page shows the full price, including GST and any delivery charge, before you pay.`,
      },
      {
        id: 'buyer-fee',
        title: 'Is there a fee for buyers?',
        content: 'No. Buyers pay the price shown on the batch page, including delivery, with no HunchLabs fee on top.',
      },
      {
        id: 'missed-fee',
        title: "What do makers pay if a batch doesn't reach its goal?",
        content: 'Nothing. Every buyer gets a full refund and HunchLabs charges no fee.',
      },
    ],
  },
];

export default function FaqPage() {
  const allItems = FAQ_GROUPS.flatMap((group) => group.items);

  return (
    <>
      <TrackPageView pageType="guide" pageId="faq" />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: allItems.map((item) => ({
            '@type': 'Question',
            name: item.title,
            acceptedAnswer: { '@type': 'Answer', text: item.content },
          })),
        }}
      />

      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm px-gutter-md md:px-gutter-xl border-b border-slate">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-md">
          <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Questions &amp; answers</span>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-3xl text-balance">
            Straight answers about pre-orders, refunds and fees.
          </h1>
          <p className="font-body text-body-lg text-muted max-w-prose">{COPY.refundGeneric} Everything else is below.</p>
        </div>
      </section>

      {/* FAQS + CONTACT */}
      <section className="py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-8 flex flex-col gap-gutter-xl">
            {FAQ_GROUPS.map((group) => (
              <div key={group.heading} className="flex flex-col gap-gutter-md">
                <h2 className="font-title text-title-lg text-cloud">{group.heading}</h2>
                <AccordionGroup items={group.items} />
              </div>
            ))}
          </div>

          <Card id="contact" redEdge className="lg:col-span-4 lg:sticky lg:top-28 p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <Mail className="w-5 h-5 text-accent-red" aria-hidden="true" />
              <h2 className="font-title text-title-lg text-cloud">Questions? Write to us</h2>
            </div>
            <p className="font-body text-body-md text-muted">
              Email us and a person will reply. Please don’t send payment or bank details by email.
            </p>
            <p className="rounded-sm bg-obsidian border border-dashed border-accent-red/60 p-gutter-sm font-label text-label-sm text-cloud">
              {SUPPORT_CONTACT.email}
              <span className="block text-muted">{SUPPORT_CONTACT.hours}</span>
            </p>
            <p className="font-body text-body-md text-muted">
              Complaint about an order or a maker? Contact our{' '}
              <Link href="/legal#grievance" className="text-accent-red underline">
                grievance officer
              </Link>
              .
            </p>
            <div className="flex flex-wrap gap-gutter-sm">
              <CtaLink href="/waitlist">Join the waitlist</CtaLink>
              <CtaLink href="/waitlist?role=buyer" variant="secondary">
                Get first-batch alerts
              </CtaLink>
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
