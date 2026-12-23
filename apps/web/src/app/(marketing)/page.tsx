'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  Info,
  Layers,
  Package,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { Badge, Card, DemoDataBadge } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';

const USE_CASES = [
  {
    name: 'Food & Snacks',
    summary:
      'Set pre-order batch value and whole-order case MOQs before committing co-packing runs.',
    detail:
      'Lock ₹2,45,000 in Assured Batch Capital across 500 pre-order packs (₹490/bundle) before triggering factory dispatch.',
  },
  {
    name: 'Personal Care',
    summary:
      'Secure Assured Batch Capital for clinical-grade formulation runs and whole-order bottle lots.',
    detail:
      'Configure ₹499 trial kits and ₹1,299 full-batch pre-orders with escrow-backed production thresholds in INR.',
  },
  {
    name: 'Fashion',
    summary:
      'Collect whole-order pre-order value for capsule drops before cutting fabric or dyeing lots.',
    detail:
      'Set size-wise pre-order commitments and release your first apparel batch only once Assured Batch Capital is met.',
  },
  {
    name: 'Home & Living',
    summary:
      'Bundle ceramic, steel, and home SKUs into whole-order pre-order dispatches with covered margins.',
    detail:
      'Guarantee supplier MOQ coverage with pre-order deposits and automated regional dispatch scheduling.',
  },
  {
    name: 'Hardware & Kits',
    summary:
      'Fund first-batch PCB and enclosure runs using verified pre-order value instead of personal debt.',
    detail:
      'Set milestone-based Batch Capital gates so tooling, assembly, and whole-order shipping stay fully backed.',
  },
  {
    name: 'Wholesale & B2B',
    summary:
      'Lock institutional and retail buyer pre-order values for consolidated whole-order pallet dispatch.',
    detail:
      'Collect GST-compliant purchase commitments so sellers start batch production with assured receivables.',
  },
] as const;

export default function HomePage() {
  const [selectedUseCase, setSelectedUseCase] = useState<(typeof USE_CASES)[number]>(USE_CASES[0]);

  return (
    <MarketingShell>
      {/* HERO SECTION */}
      <section className="hero-ambient pt-gutter-xl pb-section-sm md:pt-section-sm md:pb-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <Badge tone="neutral" dot className="self-start">
              Pre-order value · Whole-order dispatch · Assured Batch Capital
            </Badge>

            <h1 className="font-display text-display-xl-mobile md:text-display-xl text-cloud text-balance">
              Lock your Assured Batch Capital before you start your first batch.
            </h1>

            <p className="font-body text-body-lg text-muted max-w-prose text-pretty">
              Set up pre-order values for dispatching the whole order—so every seller secures
              Assured Batch Capital in escrow before producing and shipping their first batch of
              product.
            </p>

            <div className="flex flex-wrap items-center gap-gutter-md">
              <Link
                href="/workspace"
                className="inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg py-3 font-label text-label-lg transition-transform duration-state-change ease-state-change hover:bg-signal-red hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
              >
                Set up pre-order batch
              </Link>
              <Link
                href="/how-it-works"
                className="inline-flex items-center justify-center gap-gutter-sm rounded-full border border-slate bg-carbon/80 text-cloud px-gutter-lg py-3 font-label text-label-lg transition-colors duration-state-change ease-state-change hover:border-muted hover:bg-slate/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
              >
                Explore how it works
              </Link>
              <Link
                href="/examples"
                className="inline-flex items-center justify-center gap-gutter-xs rounded-full px-gutter-md py-3 font-label text-label-lg text-accent-red hover:text-cloud focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
              >
                Inspect sample batch
              </Link>
            </div>

            {/* Glass Insight Panel */}
            <Card variant="glass" redEdge className="max-w-2xl flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <BarChart3 className="w-5 h-5 text-accent-red" aria-hidden="true" />
                  <span className="font-title text-title-md text-cloud">
                    Sample first-batch capital tracker
                  </span>
                </div>
                <DemoDataBadge label="Illustrative batch data" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <div className="rounded-sm bg-obsidian/80 border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-muted">Target Batch Capital</span>
                  <span className="font-headline text-headline-md text-cloud tabular-nums">
                    ₹2,50,000
                  </span>
                  <span className="font-label text-label-sm text-muted">
                    First batch MOQ cover
                  </span>
                </div>
                <div className="rounded-sm bg-obsidian/80 border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-muted">Pre-order value</span>
                  <span className="font-headline text-headline-md text-cloud tabular-nums">
                    ₹2,18,500
                  </span>
                  <span className="font-label text-label-sm text-accent-red tabular-nums">
                    87.4% batch funded
                  </span>
                </div>
                <div className="rounded-sm bg-obsidian/80 border border-slate p-gutter-md flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-muted">Whole-order units</span>
                  <span className="font-headline text-headline-md text-cloud tabular-nums">445</span>
                  <span className="font-label text-label-sm text-muted tabular-nums">
                    500-unit dispatch lot
                  </span>
                </div>
              </div>
            </Card>
          </div>

          {/* Dimensional Hero Visual */}
          <div className="lg:col-span-5 relative flex items-center justify-center">
            <div className="relative w-full max-w-lg rounded-lg overflow-hidden border border-slate bg-gradient-to-b from-carbon to-obsidian red-edge-top shadow-[0_24px_60px_-15px_rgba(0,0,0,0.9)]">
              <img
                src="/images/3d_validation_cube.jpg"
                alt="3D isometric obsidian and frosted glass batch protection cube with signal red core"
                className="w-full h-auto object-cover aspect-[4/3]"
              />
              <div className="p-gutter-md bg-carbon/90 backdrop-blur-md border-t border-slate flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-sm text-muted">
                  Set Pre-order Value. Lock Your First-Batch Capital.
                </span>
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-accent-red">
                  <FlaskConical className="w-4 h-4" aria-hidden="true" />
                  <span>Batch Vault</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PROBLEM & PROMISE */}
      <section
        id="problem"
        className="border-t border-slate bg-carbon/40 py-section-sm px-gutter-md md:px-gutter-xl"
      >
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-5 flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              The seller challenge
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
              Starting a first batch without backed pre-order value risks everything.
            </h2>
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
            <Card variant="elevated" redEdge className="flex flex-col gap-gutter-sm">
              <Package className="w-6 h-6 text-muted" aria-hidden="true" />
              <h3 className="font-title text-title-lg text-cloud">Unbacked MOQs &amp; dead stock</h3>
              <p className="font-body text-body-md text-muted">
                Paying for raw materials, packaging moulds, and factory runs before orders are
                secured leaves sellers holding unsold inventory.
              </p>
            </Card>
            <Card variant="elevated" redEdge className="flex flex-col gap-gutter-sm">
              <Truck className="w-6 h-6 text-accent-red" aria-hidden="true" />
              <h3 className="font-title text-title-lg text-cloud">Fragmented partial shipping</h3>
              <p className="font-body text-body-md text-muted">
                Dribbling out single units ruins unit economics. HunchLabs groups buyer commitments
                for whole-order dispatch once your Batch Capital hits 100%.
              </p>
            </Card>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS BENTO */}
      <section id="how-it-works" className="border-t border-slate py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-sm max-w-2xl">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Workflow
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
              How HunchLabs funds your first batch
            </h2>
            <p className="font-body text-body-lg text-muted">
              Bring your own buyer list (BYOA) at a low setup fee, or tap our verified pre-order
              buyer network to reach your whole-order Batch Capital target faster.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
            <div className="lg:col-span-5 rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col justify-between">
              <img
                src="/images/3d_analytics_prism.jpg"
                alt="3D obsidian and smoked glass batch protection prism"
                className="w-full h-56 object-cover"
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-sm">
                <span className="font-label text-label-sm text-accent-red">
                  Batch Capital Engine
                </span>
                <h3 className="font-title text-title-lg text-cloud">
                  Backed pre-orders before batch start
                </h3>
                <p className="font-body text-body-md text-muted">
                  Every batch locks unit pre-order value, whole-order dispatch rules, buyer escrow
                  protection, and seller Batch Capital milestones in one place.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              <Card className="h-full flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between">
                    <Wallet className="w-6 h-6 text-accent-red" aria-hidden="true" />
                    <span className="font-label text-label-sm text-muted tabular-nums">Step 1</span>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-title text-title-lg text-cloud">Set pre-order value</h3>
                    <p className="font-label text-label-sm text-muted">
                      Unit price &amp; Batch Capital goal
                    </p>
                  </div>
                  <p className="font-body text-body-md text-muted">
                    Define the per-unit or bundle pre-order price in INR and set the exact Assured
                    Batch Capital required to fund your first batch.
                  </p>
                </div>
                <div className="pt-gutter-sm border-t border-slate/60 font-label text-label-sm text-muted">
                  Setup time: ~10 minutes
                </div>
              </Card>

              <Card className="h-full flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between">
                    <Users className="w-6 h-6 text-accent-red" aria-hidden="true" />
                    <span className="font-label text-label-sm text-muted tabular-nums">Step 2</span>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-title text-title-lg text-cloud">Collect whole orders</h3>
                    <p className="font-label text-label-sm text-muted">
                      Own buyers or verified network
                    </p>
                  </div>
                  <p className="font-body text-body-md text-muted">
                    Share a pre-order link with your customers or open to verified Indian buyers by
                    city, state, and dispatch zone.
                  </p>
                </div>
                <div className="pt-gutter-sm border-t border-slate/60 font-label text-label-sm text-muted">
                  Escrow-backed commitments
                </div>
              </Card>

              <Card className="h-full flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between">
                    <ClipboardList className="w-6 h-6 text-accent-red" aria-hidden="true" />
                    <span className="font-label text-label-sm text-muted tabular-nums">Step 3</span>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-title text-title-lg text-cloud">Produce &amp; dispatch</h3>
                    <p className="font-label text-label-sm text-muted">
                      Whole-order batch release
                    </p>
                  </div>
                  <p className="font-body text-body-md text-muted">
                    Once your Assured Batch Capital threshold is met, release your first batch into
                    production and dispatch the whole order with an immutable manifest.
                  </p>
                </div>
                <div className="pt-gutter-sm border-t border-slate/60 font-label text-label-sm text-muted">
                  Start batch / Extend / Refund
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* SIX BATCH CONTROLS */}
      <section className="border-t border-slate bg-carbon/40 py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-sm max-w-2xl">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
              Batch controls
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
              Six controls built for first-batch pre-orders
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">
            {[
              {
                icon: ShieldCheck,
                title: 'Assured Batch Capital',
                desc: 'Lock the minimum INR pre-order pool needed to cover raw materials, tooling, and first-batch production.',
              },
              {
                icon: Package,
                title: 'Whole-Order Packaging',
                desc: 'Configure master cartons, SKU bundles, and single-lot dispatch configurations before manufacture.',
              },
              {
                icon: SlidersHorizontal,
                title: 'Order Tier Rules',
                desc: 'Set unit minimums, early-batch slabs, and quantity caps per buyer or regional dispatch hub.',
              },
              {
                icon: Wallet,
                title: 'Pre-Order Value Pricing',
                desc: 'Define transparent INR pre-order prices, deposits, and 18% GST tax breakdowns upfront.',
              },
              {
                icon: CheckCircle2,
                title: 'Buyer Verification',
                desc: 'Prevent duplicate or fake reservations with OTP, pin-code eligibility, and commitment checks.',
              },
              {
                icon: Zap,
                title: 'Whole-Order Dispatch',
                desc: 'Hold orders in escrow until the Assured Batch Capital goal is reached, then dispatch the complete lot together.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <Icon className="w-5 h-5 text-accent-red" aria-hidden="true" />
                    <h3 className="font-title text-title-md text-cloud">{item.title}</h3>
                  </div>
                  <p className="font-body text-body-md text-muted">{item.desc}</p>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* INTERACTIVE USE CASES */}
      <section className="border-t border-slate py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-sm max-w-2xl">
              <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                Seller categories
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
                Built for physical batches &amp; whole-order dispatch
              </h2>
            </div>
            <p className="font-body text-body-md text-muted">
              Select any category to preview its pre-order value and Batch Capital setup.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">
            {USE_CASES.map((uc) => {
              const isSelected = selectedUseCase.name === uc.name;
              return (
                <button
                  key={uc.name}
                  type="button"
                  onClick={() => setSelectedUseCase(uc)}
                  className={`text-left group h-full rounded-md bg-carbon border p-gutter-lg flex flex-col justify-between gap-gutter-md transition-all duration-state-change hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red ${
                    isSelected ? 'border-accent-red red-edge-top' : 'border-slate hover:border-accent-red/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-gutter-sm w-full">
                    <h3 className="font-title text-title-lg text-cloud">{uc.name}</h3>
                    <ArrowUpRight
                      className={`w-5 h-5 transition-colors ${
                        isSelected ? 'text-accent-red' : 'text-muted group-hover:text-accent-red'
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="font-body text-body-md text-muted">{uc.summary}</p>
                </button>
              );
            })}
          </div>

          <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-title text-title-md text-cloud">
                Selected batch template: {selectedUseCase.name}
              </span>
              <p className="font-body text-body-md text-muted">{selectedUseCase.detail}</p>
            </div>
            <Link
              href="/workspace"
              className="shrink-0 inline-flex items-center justify-center rounded-full border border-slate bg-obsidian text-cloud px-gutter-md py-2.5 font-label text-label-lg hover:border-accent-red transition-colors duration-state-change"
            >
              Use this batch template
            </Link>
          </Card>
        </div>
      </section>

      {/* ASSURED BATCH CAPITAL & SAMPLE BATCH LEDGER PREVIEW */}
      <section className="border-t border-slate bg-carbon/40 py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-5 flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                Batch protection &amp; trust
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
                Assured Batch Capital, not unbacked promises
              </h2>
              <p className="font-body text-body-md text-muted">
                Every HunchLabs pre-order batch tracks locked pre-order value, Batch Capital
                funding percentage, regional dispatch readiness, and refund guardrails in real time.
              </p>
            </div>

            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-start gap-gutter-md">
                <ShieldCheck className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="font-title text-title-md text-cloud">
                    Batch Capital locked before production
                  </h3>
                  <p className="font-body text-body-md text-muted">
                    Sellers only start manufacturing their first batch once verified pre-orders meet
                    or exceed the configured Assured Batch Capital threshold.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-gutter-md">
                <Layers className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="font-title text-title-md text-cloud">
                    Whole-order dispatch consolidation
                  </h3>
                  <p className="font-body text-body-md text-muted">
                    Individual pre-orders roll into one consolidated batch manifest for
                    cost-efficient, predictable whole-order dispatch.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-gutter-md">
                <Info className="w-5 h-5 text-accent-red mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="font-title text-title-md text-cloud">
                    Automatic buyer refund protection
                  </h3>
                  <p className="font-body text-body-md text-muted">
                    If a batch does not reach its Assured Batch Capital goal before the cutoff date,
                    held buyer commitments are reconciled and refunded transparently.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <Card className="lg:col-span-7 p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-md border-b border-slate">
              <div>
                <DemoDataBadge label="Illustrative batch ledger" />
                <h3 className="font-title text-title-lg text-cloud mt-2">
                  Cold-Brew Oat Concentrate — First Batch (500ml)
                </h3>
              </div>
              <Badge tone="neutral" className="tabular-nums">
                Batch Capital: ₹2,50,000 · BLR, BOM, PNQ
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
              <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-sm">
                <span className="font-label text-label-sm text-muted">
                  Committed pre-order value
                </span>
                <span className="font-headline text-headline-md text-cloud tabular-nums">87%</span>
                <div className="w-full h-2 rounded-full bg-slate overflow-hidden">
                  <div className="h-full bg-muted rounded-full w-[87%]" />
                </div>
                <span className="font-label text-label-sm text-muted">
                  ₹2,18,500 secured of ₹2,50,000 goal
                </span>
              </div>
              <div className="rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-sm">
                <span className="font-label text-label-sm text-muted">
                  Whole-order dispatch readiness
                </span>
                <span className="font-headline text-headline-md text-accent-red tabular-nums">
                  445 / 500
                </span>
                <div className="w-full h-2 rounded-full bg-slate overflow-hidden">
                  <div className="h-full bg-signal-red rounded-full w-[89%]" />
                </div>
                <span className="font-label text-label-sm text-muted">
                  55 units left to trigger batch dispatch
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate">
                    <th className="py-2 font-label text-label-sm text-muted">
                      Pre-order tier (INR)
                    </th>
                    <th className="py-2 font-label text-label-sm text-muted">Whole-order pack</th>
                    <th className="py-2 font-label text-label-sm text-muted text-right">
                      Locked batch share
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate/60 font-body text-body-md">
                  <tr>
                    <td className="py-2.5 text-cloud tabular-nums">₹490</td>
                    <td className="py-2.5 text-muted">2×250ml Starter Pack</td>
                    <td className="py-2.5 text-cloud text-right tabular-nums">46%</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-cloud tabular-nums">₹950</td>
                    <td className="py-2.5 text-muted">4×500ml Family Case</td>
                    <td className="py-2.5 text-accent-red text-right tabular-nums">38%</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-cloud tabular-nums">₹2,400</td>
                    <td className="py-2.5 text-muted">10-Pack Pantry Carton</td>
                    <td className="py-2.5 text-muted text-right tabular-nums">16%</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-slate pt-gutter-md">
              <span className="font-label text-label-sm text-muted">
                Funds stay protected until first-batch capital goal is reached.
              </span>
              <Link href="/examples" className="font-label text-label-sm text-accent-red hover:underline">
                Open full batch ledger →
              </Link>
            </div>
          </Card>
        </div>
      </section>
    </MarketingShell>
  );
}
