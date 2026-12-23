'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Badge, Card } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';

interface PlaybookCard {
  id: string;
  category: 'food' | 'beauty' | 'fashion' | 'home' | 'apps' | 'services';
  experiment: 'concept' | 'packaging' | 'pricing' | 'waitlist';
  title: string;
  badgeLabel: string;
  image: string;
  imageAlt: string;
  description: string;
  tags: string[];
  miniStudy: string;
  ctaLabel: string;
}

const PLAYBOOKS: PlaybookCard[] = [
  {
    id: 'food',
    category: 'food',
    experiment: 'packaging',
    title: 'Food & snacks',
    badgeLabel: 'Whole-Order Pack',
    image: '/images/cat_food_snacks.jpg',
    imageAlt: 'Matte black artisanal snack pouch and glass bottle on obsidian stone',
    description:
      'Set carton pre-order values and lock co-packing Batch Capital before starting your first batch.',
    tags: ['Case MOQ', 'Batch Capital', 'Price (INR)'],
    miniStudy: 'Roasted makhana 6-pack carton pre-order at ₹490 · ₹2,45,000 Batch Capital (500 lots).',
    ctaLabel: 'Use Food & snacks template',
  },
  {
    id: 'beauty',
    category: 'beauty',
    experiment: 'concept',
    title: 'Beauty & personal care',
    badgeLabel: 'First Batch',
    image: '/images/cat_personal_care.jpg',
    imageAlt: 'Smoked-glass skincare serum dropper bottle on dark carbon slate',
    description:
      'Cover contract manufacturing MOQs by collecting verified pre-order value for your opening lot.',
    tags: ['Batch MOQ', 'Escrow Cover', 'Whole Order'],
    miniStudy: 'Niacinamide barrier cream first batch at ₹499/unit · ₹1,99,600 Batch Capital (400 units).',
    ctaLabel: 'Use Personal care template',
  },
  {
    id: 'fashion',
    category: 'fashion',
    experiment: 'waitlist',
    title: 'Fashion & apparel',
    badgeLabel: 'Whole-Order Drop',
    image: '/images/cat_fashion_apparel.jpg',
    imageAlt: 'Folded heavyweight charcoal cotton apparel under studio rim light',
    description:
      'Collect size-wise pre-order commitments and lock fabric + stitching capital before cutting cloth.',
    tags: ['Size Matrix', 'Batch Capital', 'Batch Dispatch'],
    miniStudy: 'Heavyweight bamboo-cotton overshirt drop at ₹1,899 · ₹3,03,840 Batch Capital (160 units).',
    ctaLabel: 'Use Fashion template',
  },
  {
    id: 'home',
    category: 'home',
    experiment: 'pricing',
    title: 'Home & lifestyle',
    badgeLabel: 'Carton Pricing',
    image: '/images/cat_home_lifestyle.jpg',
    imageAlt: 'Minimalist ceramic and matte steel home objects on dark stone',
    description:
      'Group single and combo homeware pre-orders into whole-order freight dispatches with covered margins.',
    tags: ['Carton Value', 'Bundles', 'Freight Dispatch'],
    miniStudy: 'Insulated travel tumbler 2-pack pre-order at ₹1,199 · ₹1,67,860 Batch Capital (140 sets).',
    ctaLabel: 'Use Home template',
  },
  {
    id: 'apps',
    category: 'apps',
    experiment: 'concept',
    title: 'Hardware & Smart Kits',
    badgeLabel: 'Tooling Cover',
    image: '/images/cat_apps_saas.jpg',
    imageAlt: 'Minimal obsidian and glass connected hardware and companion interface mockups',
    description:
      'Secure enclosure, PCB, and assembly Batch Capital before starting your first hardware batch.',
    tags: ['BOM Cover', 'Pre-order Value', 'Whole Batch'],
    miniStudy: 'Smart GST POS kit pre-order at ₹4,999 · ₹4,99,900 Batch Capital (100 kits).',
    ctaLabel: 'Use Hardware & Kits template',
  },
  {
    id: 'services',
    category: 'services',
    experiment: 'pricing',
    title: 'Wholesale & B2B Supply',
    badgeLabel: 'Whole-Order Lot',
    image: '/images/cat_consumer_services.jpg',
    imageAlt: 'Curated B2B wholesale sample kit on dark obsidian slate',
    description:
      'Set wholesale pre-order slabs and consolidate whole-order dispatch across retail partners.',
    tags: ['Distributor Lot', 'GST Escrow', 'City Dispatch'],
    miniStudy: 'Artisanal pantry wholesale case at ₹3,500 · ₹5,25,000 Batch Capital (150 cases).',
    ctaLabel: 'Use Wholesale template',
  },
];

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All categories' },
  { id: 'food', label: 'Food & snacks' },
  { id: 'beauty', label: 'Beauty & personal care' },
  { id: 'fashion', label: 'Fashion & apparel' },
  { id: 'home', label: 'Home & lifestyle' },
  { id: 'apps', label: 'Hardware & Kits' },
  { id: 'services', label: 'Wholesale & B2B' },
] as const;

export default function UseCasesPage() {
  const [catFilter, setCatFilter] = useState<string>('all');
  const [expFilter, setExpFilter] = useState<string>('all');

  const filtered = PLAYBOOKS.filter(
    (p) => (catFilter === 'all' || p.category === catFilter) && (expFilter === 'all' || p.experiment === expFilter),
  );

  return (
    <MarketingShell>
      {/* TITLE BAND */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-lg">
          <Badge tone="neutral" dot className="self-start">
            Pre-order &amp; Batch Capital templates
          </Badge>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-4xl text-balance">
            One Batch Capital engine. Every first-batch product.
          </h1>
          <p className="font-body text-body-lg text-muted max-w-prose">
            Choose your product category and batch mode to configure pre-order values, whole-order
            dispatch lots, and the exact Assured Batch Capital needed before starting production.
          </p>

          <div className="pt-gutter-md flex flex-col md:flex-row md:items-center justify-between gap-gutter-md border-t border-slate">
            <div className="flex flex-wrap items-center gap-gutter-sm" role="group" aria-label="Filter by product category">
              {CATEGORY_FILTERS.map((cat) => {
                const active = catFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCatFilter(cat.id)}
                    className={
                      active
                        ? 'rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-1.5 font-label text-label-sm'
                        : 'rounded-full border border-slate bg-carbon text-muted hover:text-cloud px-gutter-md py-1.5 font-label text-label-sm'
                    }
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-gutter-sm">
              <label htmlFor="exp-type-filter" className="font-label text-label-sm text-muted shrink-0">
                Batch mode:
              </label>
              <select
                id="exp-type-filter"
                value={expFilter}
                onChange={(e) => setExpFilter(e.target.value)}
                className="rounded-full bg-carbon border border-slate text-cloud px-gutter-md py-1.5 font-label text-label-sm focus:border-accent-red focus:ring-accent-red"
              >
                <option value="all">All modes</option>
                <option value="concept">First Batch</option>
                <option value="packaging">Whole-Order Pack</option>
                <option value="pricing">Carton / Wholesale</option>
                <option value="waitlist">Drop Pre-order</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* LIGHT-NEUTRAL ALTERNATING SURFACE */}
      <section className="bg-light-surface text-light-on-surface py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
            <div className="lg:col-span-7 rounded-md bg-carbon text-cloud border border-slate shadow-[0_20px_48px_-14px_rgba(0,0,0,0.65)] overflow-hidden grid grid-cols-1 sm:grid-cols-2 items-center">
              <img
                src="/images/3d_millet_pouch.jpg"
                alt="3D studio render of matte kraft baked millet chips pouch"
                className="w-full h-52 sm:h-full object-cover"
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-sm">
                <span className="font-label text-label-sm text-accent-red">
                  Featured First Batch
                </span>
                <h2 className="font-title text-title-lg text-cloud">
                  Food &amp; Snacks · ₹2.45L Batch Capital
                </h2>
                <p className="font-body text-body-md text-muted">
                  Collect ₹490 pack pre-orders across 500 units before printing pouches or starting
                  co-packing dispatch.
                </p>
              </div>
            </div>
            <div className="lg:col-span-5 rounded-md bg-carbon text-cloud border border-slate shadow-[0_20px_48px_-14px_rgba(0,0,0,0.65)] overflow-hidden grid grid-cols-1 sm:grid-cols-2 items-center">
              <img
                src="/images/3d_validation_cube.jpg"
                alt="3D isometric batch escrow cube"
                className="w-full h-52 sm:h-full object-cover"
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-sm">
                <span className="font-label text-label-sm text-accent-red">
                  Hardware &amp; Wholesale
                </span>
                <h2 className="font-title text-title-lg text-cloud">Whole-Order Lots</h2>
                <p className="font-body text-body-md text-muted">
                  Lock upfront pre-order value and consolidate full-lot dispatch once funded.
                </p>
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <Card variant="light" className="text-center flex flex-col items-center gap-gutter-md p-gutter-xl">
              <h2 className="font-title text-title-lg text-light-on-surface">
                No matching batch templates
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Reset filters to view all 6 pre-order batch playbooks.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCatFilter('all');
                  setExpFilter('all');
                }}
                className="rounded-full bg-light-primary text-light-on-primary px-gutter-lg py-2.5 font-label text-label-lg"
              >
                Reset filters
              </button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
              {filtered.map((card) => (
                <article
                  key={card.id}
                  className="h-full rounded-md bg-light-surface-container border border-light-outline shadow-[0_12px_32px_-8px_rgba(8,9,11,0.12)] overflow-hidden flex flex-col justify-between transition-transform duration-state-change hover:-translate-y-0.5"
                >
                  <div>
                    <img
                      src={card.image}
                      alt={card.imageAlt}
                      className="w-full h-48 object-cover"
                    />
                    <div className="p-gutter-lg flex flex-col gap-gutter-md">
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <h2 className="font-title text-title-lg text-light-on-surface">
                          {card.title}
                        </h2>
                        <span className="rounded-full bg-light-surface border border-light-outline px-2.5 py-0.5 font-label text-label-sm text-light-on-surface-variant">
                          {card.badgeLabel}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {card.description}
                      </p>
                      <div className="flex flex-wrap gap-gutter-xs">
                        {card.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-sm bg-light-surface px-2 py-1 font-label text-label-sm text-light-on-surface"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <div className="rounded-sm bg-light-surface border border-light-outline p-gutter-md flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-light-primary">
                          Illustrative first-batch setup
                        </span>
                        <p className="font-body text-body-md text-light-on-surface">
                          {card.miniStudy}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="px-gutter-lg pb-gutter-lg">
                    <Link
                      href={`/workspace/kora-foods-lab/campaigns/new?category=${card.category}`}
                      className="w-full inline-flex items-center justify-center rounded-full bg-light-primary text-light-on-primary px-gutter-lg py-2.5 font-label text-label-lg hover:bg-signal-red transition-colors duration-state-change"
                    >
                      {card.ctaLabel}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </MarketingShell>
  );
}
