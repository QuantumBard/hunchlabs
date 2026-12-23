'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  GitCompare,
  PieChart,
  TrendingUp,
} from 'lucide-react';
import { Badge, Card } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';

const STAGES = [
  {
    id: 1,
    title: 'Set batch target',
    shortDesc: 'Define your first-batch production cost and Assured Batch Capital in INR.',
    detailTitle: 'Set pre-order value & Batch Capital threshold',
    detailBody:
      'Before manufacturing a single unit, calculate your first-batch cost—such as ₹2,45,000 across 500 packs at ₹490—and lock that Assured Batch Capital target as your production trigger.',
    output: 'Batch Capital brief + MOQ',
  },
  {
    id: 2,
    title: 'Configure whole order',
    shortDesc: 'Set unit pre-order values, carton bundles, and whole-order dispatch rules.',
    detailTitle: 'Configure whole-order pre-order tiers',
    detailBody:
      'Use structured pre-order blocks (unit pricing, pack sizes, regional dispatch eligibility, and cutoff dates) and preview the buyer checkout flow before publishing.',
    output: 'Immutable batch terms (v1.0)',
  },
  {
    id: 3,
    title: 'Collect commitments',
    shortDesc: 'Gather verified buyer pre-orders from your own list or buyer network.',
    detailTitle: 'Fill the Batch Capital pool with verified pre-orders',
    detailBody:
      'Share your batch link with your WhatsApp/community buyers at a low setup fee, or open to verified Indian buyer hubs with transparent escrow protection.',
    output: 'Escrow-backed buyer orders',
  },
  {
    id: 4,
    title: 'Verify Batch Capital',
    shortDesc: 'Track committed pre-order value, deduplicate orders, and lock batch funds.',
    detailTitle: 'Confirm 100% batch funding before production',
    detailBody:
      'Automated duplicate and payment checks verify every pre-order commitment. Once the Assured Batch Capital target is reached, your first-batch capital is confirmed.',
    output: 'Funded batch release snapshot',
  },
  {
    id: 5,
    title: 'Produce & dispatch',
    shortDesc: 'Start your first batch of product and dispatch the whole order together.',
    detailTitle: 'Whole-order dispatch manifest & settlement',
    detailBody:
      'Every funded batch generates a zone-wise dispatch manifest, packing breakdown, and escrow settlement schedule so you ship the entire first batch cleanly.',
    output: 'Whole-order dispatch manifest',
  },
] as const;

export default function HowItWorksPage() {
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const current = STAGES[activeStageIdx] ?? STAGES[0];

  return (
    <MarketingShell>
      {/* HERO */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm md:pb-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              Pre-order &amp; dispatch workflow
            </Badge>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-cloud text-balance">
              From pre-order value to whole-order dispatch in one flow.
            </h1>
            <p className="font-body text-body-lg text-muted max-w-prose text-pretty">
              Five structured stages take you from pricing your first batch to securing Assured
              Batch Capital—so you produce with certainty and dispatch the whole order on schedule.
            </p>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <Link
                href="/workspace"
                className="inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-3 font-label text-label-lg hover:bg-signal-red transition-colors duration-state-change"
              >
                Set up your first batch
              </Link>
              <a
                href="#what-you-get"
                className="inline-flex items-center justify-center rounded-full border border-slate bg-carbon/80 text-cloud px-gutter-lg py-3 font-label text-label-lg hover:border-muted transition-colors duration-state-change"
              >
                See what you get
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-lg overflow-hidden border border-slate bg-carbon red-edge-top">
              <img
                src="/images/how_it_works_process.jpg"
                alt="Five aligned obsidian prisms connected by a fine signal red beam"
                className="w-full h-auto object-cover aspect-[16/9]"
              />
              <div className="p-gutter-md border-t border-slate flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-sm text-muted">
                  5-stage pre-order &amp; dispatch pipeline
                </span>
                <span className="font-label text-label-sm text-accent-red tabular-nums">
                  100% Batch Capital before launch
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FIVE CONNECTED STAGES */}
      <section className="border-t border-slate bg-carbon/40 py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-sm max-w-2xl">
              <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                Five stages
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
                A disciplined path from pre-order value to whole-order dispatch
              </h2>
            </div>
            <p className="font-body text-body-md text-muted">
              Select any stage to inspect its inputs and outputs.
            </p>
          </div>

          <div className="relative">
            <div className="hidden lg:block absolute top-6 left-6 right-6 h-px bg-slate" aria-hidden="true" />
            <div className="lg:hidden absolute top-6 bottom-6 left-5 w-px bg-slate" aria-hidden="true" />

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-gutter-lg relative">
              {STAGES.map((stage, idx) => {
                const active = idx === activeStageIdx;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setActiveStageIdx(idx)}
                    aria-pressed={active}
                    className={`text-left group flex lg:flex-col items-start gap-gutter-md rounded-md bg-carbon/90 backdrop-blur-md border p-gutter-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red ${
                      active ? 'border-accent-red/70 red-edge-top' : 'border-slate hover:border-muted'
                    }`}
                  >
                    <span
                      className={`relative z-10 shrink-0 w-10 h-10 rounded-full flex items-center justify-center font-label text-label-lg tabular-nums ${
                        active
                          ? 'bg-dark-primary text-dark-on-primary'
                          : 'bg-obsidian border border-signal-red text-cloud'
                      }`}
                    >
                      {stage.id}
                    </span>
                    <div className="flex flex-col gap-gutter-xs">
                      <h3 className="font-title text-title-md text-cloud">{stage.title}</h3>
                      <p className="font-body text-body-md text-muted">{stage.shortDesc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <Card variant="glass" redEdge className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-center">
            <div className="md:col-span-8 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                Stage {current.id} detail
              </span>
              <h3 className="font-title text-title-lg text-cloud">{current.detailTitle}</h3>
              <p className="font-body text-body-md text-muted">{current.detailBody}</p>
            </div>
            <div className="md:col-span-4 rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-muted">Stage output</span>
              <span className="font-title text-title-md text-cloud">{current.output}</span>
            </div>
          </Card>
        </div>
      </section>

      {/* DELIVERABLES */}
      <section id="what-you-get" className="border-t border-slate py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-sm max-w-2xl">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Deliverables
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
              What you get with every pre-order batch
            </h2>
            <p className="font-body text-body-md text-muted">
              No guesswork spreadsheets. Every batch delivers verified Assured Batch Capital totals
              and whole-order dispatch packs.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
            <div className="lg:col-span-4 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col justify-between">
              <img
                src="/images/3d_analytics_prism.jpg"
                alt="3D obsidian analytics prism showing batch dispatch deliverables"
                className="w-full h-52 object-cover"
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-accent-red">
                  Batch-ready dispatch pack
                </span>
                <h3 className="font-title text-title-md text-cloud">
                  Every batch outputs locked coverage
                </h3>
                <p className="font-body text-body-md text-muted">
                  Delivered with Batch Capital verification, GST breakdown, and whole-order
                  routing.
                </p>
              </div>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md items-stretch">
              {[
                {
                  icon: CheckCircle2,
                  title: 'Verified pre-orders',
                  desc: 'Deduplicated, payment-backed buyer commitments mapped to SKU variants.',
                },
                {
                  icon: PieChart,
                  title: 'Dispatch zone split',
                  desc: 'Exact unit counts by city tier, pin cluster, and master-carton destination.',
                },
                {
                  icon: AlertTriangle,
                  title: 'Cancellation guardrails',
                  desc: 'Clear cutoff rules and shortfall refund logic if Batch Capital is not met.',
                },
                {
                  icon: TrendingUp,
                  title: 'Batch Capital progress',
                  desc: 'Live tracking of pre-order value committed vs. first-batch manufacturing floor.',
                },
                {
                  icon: GitCompare,
                  title: 'Pack & tier mix',
                  desc: 'Side-by-side demand across single packs, family boxes, and wholesale cartons.',
                },
                {
                  icon: ClipboardList,
                  title: 'Whole-order manifest',
                  desc: 'Exportable dispatch sheet to start production and ship the complete batch.',
                },
              ].map((d) => {
                const Icon = d.icon;
                return (
                  <Card key={d.title} className="h-full flex flex-col gap-gutter-sm">
                    <Icon className="w-5 h-5 text-accent-red" aria-hidden="true" />
                    <h3 className="font-title text-title-md text-cloud">{d.title}</h3>
                    <p className="font-body text-body-md text-muted">{d.desc}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
