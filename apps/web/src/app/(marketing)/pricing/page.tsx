'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Badge, Card, DemoDataBadge, formatInrMinor } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';
import { computeCampaignEstimateInr } from '@/lib/mock-service';

const OFFERS = [
  {
    name: 'Free Batch Draft',
    price: '₹0',
    cadence: 'Configure & preview',
    desc: '1 active product SKU, pre-order value setup, buyer checkout preview, and Batch Capital estimate before launch.',
    cta: 'Start free workspace',
    href: '/workspace',
    featured: false,
  },
  {
    name: 'Own-Buyers Batch Lite',
    price: '₹499',
    cadence: 'Per batch · + GST',
    desc: 'Bring your own WhatsApp/waitlist buyers. Up to 100 verified pre-order commitments and whole-order dispatch sheet.',
    cta: 'Draft own-buyer batch',
    href: '/workspace/kora-foods-lab/campaigns/new',
    featured: false,
  },
  {
    name: 'Own-Buyers Batch Plus',
    price: '₹999',
    cadence: 'Per batch · + GST',
    desc: 'Up to 300 whole-order commitments, regional dispatch quotas, Batch Capital milestone lock, and CSV manifest.',
    cta: 'Choose Batch Plus',
    href: '/workspace/kora-foods-lab/campaigns/new',
    featured: true,
  },
  {
    name: 'Network Pre-order Quote',
    price: '₹149+',
    cadence: 'Per fulfilled order slot',
    desc: 'HunchLabs-verified buyer network with disclosed setup fee, buyer protection escrow, and dispatch coordination.',
    cta: 'Estimate batch cost',
    href: '#estimator',
    featured: false,
  },
  {
    name: 'Managed Batch Launch',
    price: '₹9,900',
    cadence: 'Fixed scope · + GST',
    desc: 'Pre-order pricing setup, Batch Capital structuring, whole-order dispatch QA, and settlement schedule.',
    cta: 'Request launch desk',
    href: '/faq#contact-form-section',
    featured: false,
  },
];

export default function PricingPage() {
  const [source, setSource] = useState<'BYOA' | 'HUNCHLABS_PANEL'>('HUNCHLABS_PANEL');
  const [sampleSize, setSampleSize] = useState<number>(100);
  const estimate = computeCampaignEstimateInr({
    recruitmentSource: source,
    targetCompletes: sampleSize,
  });

  return (
    <MarketingShell>
      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              Per-batch INR pricing · No mandatory monthly subscription
            </Badge>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud max-w-4xl text-balance">
              Secure your Batch Capital before you spend on production.
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose">
              Configure your pre-order value and whole-order dispatch tiers for free. Pay one-time
              per batch when you publish—with platform setup, buyer protection escrow, dispatch ops,
              and 18% GST separated transparently.
            </p>
          </div>
          <div className="lg:col-span-5 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_24px_60px_-15px_rgba(0,0,0,0.9)] overflow-hidden">
            <img
              src="/images/3d_credits_coin.jpg"
              alt="3D stacked obsidian and titanium batch escrow tokens"
              className="w-full h-56 object-cover"
            />
            <div className="p-gutter-md border-t border-slate flex items-center justify-between">
              <span className="font-label text-label-sm text-muted">
                Separated buyer cover &amp; platform fee
              </span>
              <span className="font-label text-label-sm text-accent-red tabular-nums">
                18% GST Invoices
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* OFFERS GRID */}
      <section className="border-t border-slate bg-carbon/40 py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-stretch">
            {OFFERS.map((offer) => (
              <article
                key={offer.name}
                className={`h-full rounded-md bg-carbon border p-gutter-lg flex flex-col justify-between gap-gutter-lg ${
                  offer.featured ? 'border-accent-red/70 red-edge-top' : 'border-slate'
                }`}
              >
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <h2 className="font-title text-title-lg text-cloud">{offer.name}</h2>
                    {offer.featured ? <Badge tone="primary">Popular</Badge> : null}
                  </div>
                  <div className="flex items-baseline gap-gutter-xs">
                    <span className="font-headline text-headline-md text-cloud tabular-nums">
                      {offer.price}
                    </span>
                  </div>
                  <span className="font-label text-label-sm text-muted">{offer.cadence}</span>
                  <p className="font-body text-body-md text-muted pt-gutter-xs">{offer.desc}</p>
                </div>
                <Link
                  href={offer.href}
                  className={`w-full inline-flex items-center justify-center rounded-full px-gutter-md py-2.5 font-label text-label-lg transition-colors duration-state-change ${
                    offer.featured
                      ? 'bg-dark-primary text-dark-on-primary hover:bg-signal-red'
                      : 'border border-slate bg-obsidian text-cloud hover:border-muted'
                  }`}
                >
                  {offer.cta}
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* INTERACTIVE ESTIMATOR + TRANSPARENT BILLING */}
      <section id="estimator" className="border-t border-slate py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-6 flex flex-col gap-gutter-md">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Transparent billing model
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
              Batch escrow, buyer protection, and platform fees stay separated
            </h2>
            <p className="font-body text-body-md text-muted">
              Bring your own buyer community (BYOA) if you already have a WhatsApp waitlist or
              wholesale buyers. Pay network acquisition and buyer-protection ops only when
              HunchLabs sources verified pre-order slots for your first batch.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-sm">
              <Card>
                <h3 className="font-title text-title-md text-cloud mb-1">Own-buyers entry</h3>
                <p className="font-body text-body-md text-muted">
                  Set pre-order value, lock your Batch Capital target, and manage whole-order
                  dispatch for your own list at a low one-time fee.
                </p>
              </Card>
              <Card>
                <h3 className="font-title text-title-md text-cloud mb-1">Immutable quote lock</h3>
                <p className="font-body text-body-md text-muted">
                  Every batch generates a snapshotted INR quote before launch—never hidden fees or
                  surprise dispatch surcharges.
                </p>
              </Card>
            </div>
          </div>

          <Card redEdge className="lg:col-span-6 flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-slate pb-gutter-sm">
              <h3 className="font-title text-title-lg text-cloud">
                Interactive batch launch cost estimator
              </h3>
              <DemoDataBadge label="Illustrative pilot rates" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="est-source" className="font-label text-label-sm text-cloud">
                  Buyer channel
                </label>
                <select
                  id="est-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value as 'BYOA' | 'HUNCHLABS_PANEL')}
                  className="min-h-[44px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-body text-body-md"
                >
                  <option value="BYOA">BYOA (Own buyer list)</option>
                  <option value="HUNCHLABS_PANEL">HunchLabs Buyer Network</option>
                </select>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="est-n" className="font-label text-label-sm text-cloud">
                  Target whole-order units (MOQ)
                </label>
                <select
                  id="est-n"
                  value={sampleSize}
                  onChange={(e) => setSampleSize(Number(e.target.value))}
                  className="min-h-[44px] rounded-sm bg-obsidian border border-slate text-cloud px-3 py-2 font-body text-body-md tabular-nums"
                >
                  <option value={30}>30 pre-order slots</option>
                  <option value={50}>50 pre-order slots</option>
                  <option value={100}>100 pre-order slots</option>
                  <option value={200}>200 pre-order slots</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate font-body text-body-md">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-muted">Platform / batch setup fee</span>
                <span className="text-cloud tabular-nums">
                  {formatInrMinor(estimate.serviceFeeMinor)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-muted">
                  Buyer protection reserve ({source === 'BYOA' ? '0' : `${sampleSize} × ₹40`})
                </span>
                <span className="text-cloud tabular-nums">
                  {formatInrMinor(estimate.incentiveMinor)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-muted">Buyer verification &amp; dispatch QA ops</span>
                <span className="text-cloud tabular-nums">
                  {formatInrMinor(estimate.panelRecruitmentMinor)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-muted">GST (18% with GSTIN invoice)</span>
                <span className="text-cloud tabular-nums">{formatInrMinor(estimate.gstMinor)}</span>
              </div>
              <div className="py-3 flex items-center justify-between font-title text-title-md">
                <span className="text-cloud">Indicative total payable (INR)</span>
                <span className="text-accent-red tabular-nums">
                  {formatInrMinor(estimate.totalMinor)}
                </span>
              </div>
            </div>

            <Link
              href="/workspace/kora-foods-lab/campaigns/new"
              className="w-full inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-3 font-label text-label-lg hover:bg-signal-red transition-colors duration-state-change"
            >
              Start pre-order batch with this setup
            </Link>
          </Card>
        </div>
      </section>
    </MarketingShell>
  );
}
