'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Badge, Card, DemoDataBadge, Tabs } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';

type ReportTab = 'overview' | 'audience' | 'questions' | 'findings' | 'methodology';

export default function ExamplesPage() {
  const [activeTab, setActiveTab] = useState<ReportTab>('overview');
  const [exportNotice, setExportNotice] = useState(false);

  return (
    <MarketingShell>
      {/* REPORT HEADER */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm px-gutter-md md:px-gutter-xl border-b border-slate">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <DemoDataBadge label="Illustrative batch ledger — sample seller data" />
            <button
              type="button"
              onClick={() => setExportNotice(true)}
              className="inline-flex items-center gap-gutter-xs rounded-full border border-slate bg-carbon px-gutter-md py-2 font-label text-label-sm text-muted hover:text-cloud hover:border-muted"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Export Dispatch Manifest (Demo)</span>
            </button>
          </div>

          {exportNotice ? (
            <div className="rounded-sm bg-carbon border border-accent-red/50 px-gutter-md py-2.5 font-label text-label-sm text-cloud flex flex-wrap items-center justify-between gap-gutter-sm">
              <span>
                Demo batch ledger: PDF/CSV manifest export is disabled on public sample batches.
                Open your workspace to export live dispatch sheets.
              </span>
              <Link href="/workspace" className="text-accent-red underline">
                Open workspace
              </Link>
            </div>
          ) : null}

          <div className="flex flex-col gap-gutter-sm">
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud text-balance">
              Baked millet chips — First-batch pre-order ledger
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose">
              Illustrative D2C snack batch setting a ₹490 whole-order pack price and ₹2,45,000
              Assured Batch Capital target before starting co-packing and dispatch.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <Card>
              <span className="font-label text-label-sm text-muted block">Batch configuration</span>
              <span className="font-title text-title-md text-cloud block mt-1">
                Whole-order 10-pack cartons
              </span>
              <span className="font-label text-label-sm text-muted">Illustrative sample batch</span>
            </Card>
            <Card>
              <span className="font-label text-label-sm text-muted block">Dispatch zones</span>
              <span className="font-title text-title-md text-cloud block mt-1">
                Bengaluru, Mumbai, Pune
              </span>
              <span className="font-label text-label-sm text-muted">3 master-carton hubs</span>
            </Card>
            <Card>
              <span className="font-label text-label-sm text-muted block">Batch Capital locked</span>
              <span className="font-title text-title-md text-cloud tabular-nums block mt-1">
                ₹2,15,600 / ₹2,45,000
              </span>
              <span className="font-label text-label-sm text-accent-red">88.0% of batch goal</span>
            </Card>
            <Card>
              <span className="font-label text-label-sm text-muted block">
                Pre-order lots committed
              </span>
              <span className="font-title text-title-md text-cloud tabular-nums block mt-1">
                440 of 500 packs
              </span>
              <span className="font-label text-label-sm text-muted">60 packs to dispatch lock</span>
            </Card>
          </div>

          <Tabs
            ariaLabel="Sample batch ledger sections"
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { id: 'overview', label: 'Overview' },
              { id: 'audience', label: 'Dispatch Zones' },
              { id: 'questions', label: 'Order Rules' },
              { id: 'findings', label: 'Batch Readiness' },
              { id: 'methodology', label: 'Protection Terms' },
            ]}
          />
        </div>
      </section>

      {/* TAB PANELS */}
      <section className="py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto">
          {activeTab === 'overview' ? (
            <div className="flex flex-col gap-gutter-xl">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
                <div className="lg:col-span-5 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col">
                  <img
                    src="/images/3d_millet_pouch.jpg"
                    alt="3D render of baked millet chips matte kraft pouch"
                    className="w-full h-48 object-cover"
                  />
                  <div className="p-gutter-lg flex flex-col gap-gutter-md">
                    <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                      First-batch threshold
                    </span>
                    <h2 className="font-title text-title-lg text-cloud">
                      Securing ₹2,45,000 Batch Capital for 500 whole-order packs
                    </h2>
                    <p className="font-body text-body-md text-muted">
                      The seller set a ₹490 pre-order value per 10-pack box so that 500 backed
                      orders fully cover co-packing, laminate pouches, and consolidated dispatch.
                    </p>
                  </div>
                </div>

                <Card className="lg:col-span-7 flex flex-col gap-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <h2 className="font-title text-title-lg text-cloud">
                      Pre-order commitment funnel (Illustrative)
                    </h2>
                    <span className="font-label text-label-sm text-muted">
                      Only paid commitments count toward Batch Capital
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
                    {[
                      { label: 'Catalog views', count: '1,480', note: 'Page visits only', accent: false },
                      { label: 'Cart starts', count: '640', note: '43.2% checked tiers', accent: false },
                      { label: 'Zone verified', count: '485', note: 'Eligible hubs', accent: false },
                      { label: 'Escrow locked', count: '440', note: '₹2,15,600 secured', accent: true },
                    ].map((step) => (
                      <div
                        key={step.label}
                        className={`rounded-sm bg-obsidian border p-gutter-md flex flex-col gap-gutter-xs ${
                          step.accent ? 'border-accent-red/60' : 'border-slate'
                        }`}
                      >
                        <span
                          className={`font-label text-label-sm ${
                            step.accent ? 'text-accent-red' : 'text-muted'
                          }`}
                        >
                          {step.label}
                        </span>
                        <span className="font-headline text-headline-md text-cloud tabular-nums">
                          {step.count}
                        </span>
                        <span className="font-label text-label-sm text-muted tabular-nums">
                          {step.note}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                <Card className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-md text-cloud">
                      Pack mix in whole-order commitments (440 lots)
                    </h3>
                    <span className="font-label text-label-sm text-muted">Verified split</span>
                  </div>
                  <div className="flex flex-col gap-gutter-md">
                    <div>
                      <div className="flex justify-between font-body text-body-md mb-1">
                        <span className="text-cloud">
                          Matte stand-up carton (10×60g Variety Box)
                        </span>
                        <span className="text-accent-red tabular-nums">66%</span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate overflow-hidden">
                        <div className="h-full bg-signal-red rounded-full w-[66%]" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between font-body text-body-md mb-1">
                        <span className="text-cloud">
                          Minimalist kraft pantry pack (Single flavour)
                        </span>
                        <span className="text-cloud tabular-nums">34%</span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate overflow-hidden">
                        <div className="h-full bg-muted rounded-full w-[34%]" />
                      </div>
                    </div>
                  </div>
                </Card>

                <Card className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-md text-cloud">
                      Pre-order value tiers (INR, illustrative)
                    </h3>
                    <span className="font-label text-label-sm text-muted">Share of Batch Capital</span>
                  </div>
                  <div className="flex flex-col gap-gutter-md">
                    {[
                      { label: '₹490 (10-pack Starter Carton)', pct: 58, accent: true },
                      { label: '₹940 (20-pack Family Case)', pct: 32, accent: false },
                      { label: '₹2,250 (50-pack Office Pantry Lot)', pct: 10, accent: false },
                    ].map((row) => (
                      <div key={row.label}>
                        <div className="flex justify-between font-body text-body-md mb-1">
                          <span className="text-cloud tabular-nums">{row.label}</span>
                          <span
                            className={`tabular-nums ${row.accent ? 'text-accent-red' : 'text-cloud'}`}
                          >
                            {row.pct}%
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-slate overflow-hidden">
                          <div
                            className={`h-full rounded-full ${row.accent ? 'bg-signal-red' : 'bg-muted'}`}
                            style={{ width: `${row.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          ) : null}

          {activeTab === 'audience' ? (
            <Card className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">
                Whole-order dispatch zones &amp; lot fulfilment (440 / 500 lots)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                  <span className="font-label text-label-sm text-muted">Bengaluru Hub</span>
                  <p className="font-headline text-headline-md text-cloud tabular-nums mt-1">
                    176 / 200
                  </p>
                  <span className="font-label text-label-sm text-accent-red">40.0% of pre-order value</span>
                </div>
                <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                  <span className="font-label text-label-sm text-muted">Mumbai Hub</span>
                  <p className="font-headline text-headline-md text-cloud tabular-nums mt-1">
                    152 / 180
                  </p>
                  <span className="font-label text-label-sm text-muted">34.5% of pre-order value</span>
                </div>
                <div className="rounded-sm bg-obsidian border border-slate p-gutter-md">
                  <span className="font-label text-label-sm text-muted">Pune Hub</span>
                  <p className="font-headline text-headline-md text-cloud tabular-nums mt-1">
                    112 / 120
                  </p>
                  <span className="font-label text-label-sm text-muted">25.5% of pre-order value</span>
                </div>
              </div>
            </Card>
          ) : null}

          {activeTab === 'questions' ? (
            <Card className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">
                Whole-order pre-order configuration (v1.0)
              </h2>
              <ol className="list-decimal list-inside flex flex-col gap-gutter-sm font-body text-body-md text-muted">
                <li>Dispatch zone check: Confirm pin code falls within Bengaluru, Mumbai, or Pune hubs</li>
                <li>Pack variant selection: Matte Variety Box vs Single-Flavour Pantry Pack</li>
                <li>Flavour split: Peri-Peri Ragi, Himalayan Salt Jowar, Tangy Tomato</li>
                <li>Pre-order value tier: ₹490 (10-pack) vs ₹940 (20-pack) vs ₹2,250 (50-pack)</li>
                <li>Escrow disclosure &amp; whole-order dispatch date acceptance</li>
              </ol>
            </Card>
          ) : null}

          {activeTab === 'findings' ? (
            <Card className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-lg text-cloud">
                  Batch status: 88% Funded (Hold &amp; Top-up)
                </h2>
                <Badge tone="primary">60 lots remaining to start batch</Badge>
              </div>
              <p className="font-body text-body-md text-muted">
                ₹2,15,600 of the ₹2,45,000 Assured Batch Capital target is locked across 440
                verified whole-order commitments. Keeping the window open for 4 more days—or
                converting 6 office pantry orders—completes the 100% funding trigger to start the
                first batch.
              </p>
            </Card>
          ) : null}

          {activeTab === 'methodology' ? (
            <Card className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">
                Escrow rules, quality exclusions &amp; refund safeguards
              </h2>
              <p className="font-body text-body-md text-muted">
                14 duplicate or unverified reservation attempts were excluded prior to Batch Capital
                calculation. Buyer funds remain held in escrow until the seller reaches 100%
                Assured Batch Capital and confirms first-batch production dispatch.
              </p>
            </Card>
          ) : null}
        </div>
      </section>
    </MarketingShell>
  );
}
