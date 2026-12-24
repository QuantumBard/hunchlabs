import type { Metadata } from 'next';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Badge, Card } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { CtaLink, Section, SectionHeader } from '../_components/marketing-ui';
import { CATEGORIES, COPY, EXAMPLES, formatInr, pageMetadata } from '../_lib/site';
import { type CategoryCard, CategoryBrowser } from './_components/category-browser';

export const metadata: Metadata = pageMetadata({
  title: 'Categories: what you can pre-sell',
  description:
    'Shelf-stable packaged food and a small number of apparel drops in the pilot, home & lifestyle (non-electrical) at public beta, personal care later.',
  path: '/use-cases',
});

const food = EXAMPLES.firstBatch;

/** Per-category detail for this page; the category list itself is the joint decision in `CATEGORIES`. */
const DETAIL: Record<string, { imageAlt: string; exampleBatch: string }> = {
  'packaged-food': {
    imageAlt: 'Snack pouch and glass bottle on a dark stone surface',
    exampleBatch: `Example: ${food.units} packs × ${formatInr(food.unitPriceRupees)} = a ${formatInr(food.goalRupees)} batch goal.`,
  },
  'fashion-apparel': {
    imageAlt: 'Folded charcoal cotton garments under studio light',
    exampleBatch: `Example: 60 overshirts × ${formatInr(1_500)} = a ${formatInr(90_000)} batch goal, with each size’s limit shown.`,
  },
  'home-lifestyle': {
    imageAlt: 'Ceramic and steel home objects on a dark stone surface',
    exampleBatch: `Example: 120 ceramic mugs × ${formatInr(600)} = a ${formatInr(72_000)} batch goal.`,
  },
  'personal-care': {
    imageAlt: 'Glass skincare dropper bottle on a dark surface',
    exampleBatch: 'Not open yet. Join the waitlist to hear when it opens.',
  },
};

const CARDS: ReadonlyArray<CategoryCard> = CATEGORIES.map((category) => ({
  ...category,
  imageAlt: DETAIL[category.id]?.imageAlt ?? '',
  exampleBatch: DETAIL[category.id]?.exampleBatch ?? '',
}));

const NOT_OFFERED = [
  'Electronics and hardware kits',
  'Wholesale and B2B supply',
  'Apps, software and services (there is nothing to dispatch)',
  'Perishable or chilled food',
] as const;

const FIT_CHECKS = [
  'Your product keeps for the whole wait: shelf-stable food, or goods that don’t spoil.',
  'You hold the licences your category needs before you take pre-orders. For food, that includes your FSSAI registration or licence.',
  'Your batch goal covers at least your supplier’s minimum order × unit cost.',
  'You can ship inside the ships-by window you set on the batch page.',
  'If you aren’t GST-registered, your batch can deliver only within your own state.',
] as const;

export default function UseCasesPage() {
  return (
    <>
      <TrackPageView pageType="guide" pageId="use-cases" />

      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-lg">
          <Badge tone="neutral" dot className="self-start">
            Categories
          </Badge>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-4xl text-balance">
            Products that are worth the wait, and keep while buyers wait.
          </h1>
          <p className="font-body text-body-lg text-muted max-w-prose">
            {COPY.categoryName.charAt(0).toUpperCase() + COPY.categoryName.slice(1)} work best for physical products
            made in one production run and shipped together. We start with shelf-stable packaged food and a few
            apparel drops, and add categories as we learn.
          </p>
        </div>
      </section>

      {/* CATEGORY CARDS */}
      <Section tinted labelledBy="categories-heading">
        <SectionHeader id="categories-heading" eyebrow="Where we are" title="What’s open, and what comes next" />
        <CategoryBrowser categories={CARDS} />
      </Section>

      {/* FIT CHECK + NOT OFFERED */}
      <Section labelledBy="fit-heading">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
          <Card variant="elevated" redEdge className="flex flex-col gap-gutter-md">
            <h2 id="fit-heading" className="font-title text-title-lg text-cloud">
              Is my product a fit?
            </h2>
            <ul className="flex flex-col gap-gutter-sm">
              {FIT_CHECKS.map((check) => (
                <li key={check} className="flex items-start gap-gutter-sm font-body text-body-md text-muted">
                  <CheckCircle2 className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{check}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-cloud">Not on HunchLabs in 2027</h2>
            <ul className="flex flex-col gap-gutter-sm">
              {NOT_OFFERED.map((item) => (
                <li key={item} className="flex items-start gap-gutter-sm font-body text-body-md text-muted">
                  <XCircle className="w-5 h-5 text-muted mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          <CtaLink href="/waitlist">{COPY.prelaunchCta}</CtaLink>
          <CtaLink href="/how-it-works" variant="secondary">
            How it works
          </CtaLink>
        </div>
      </Section>
    </>
  );
}
