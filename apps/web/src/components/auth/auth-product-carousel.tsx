'use client';

import type { KeyboardEvent, ReactNode } from 'react';
import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Lock,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';

export interface ProductSlide {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  icon: 'vault' | 'dispatch' | 'ledger' | 'network' | 'security';
  chartTitle: string;
  chartBadge: string;
  ctaLabel: string;
  ctaHref: string;
  metrics: ReadonlyArray<{ label: string; value: string }>;
}

const SLIDES: ReadonlyArray<ProductSlide> = [
  {
    id: 'batch-capital',
    eyebrow: 'Assured Batch Capital · Escrow',
    title: 'Lock your batch capital before starting production.',
    description:
      'Set pre-order values in INR and hold buyer commitments in escrow until 100% of your first-batch MOQ is covered.',
    image: '/images/3d_validation_cube.jpg',
    imageAlt: '3D obsidian and frosted glass batch protection cube with signal red core',
    icon: 'vault',
    chartTitle: 'Batch Capital (INR)',
    chartBadge: '+24.6% · 87.4%',
    ctaLabel: 'View case study',
    ctaHref: '/examples',
    metrics: [
      { label: 'Target capital', value: '₹2,50,000' },
      { label: 'Sample funded', value: '87.4%' },
      { label: 'Unbacked debt', value: '₹0' },
    ],
  },
  {
    id: 'whole-order-dispatch',
    eyebrow: 'Whole-Order Dispatch · Kora Foods Lab',
    title: 'Ship consolidated cartons, never fragmented singles.',
    description:
      'Group pre-order commitments across regional hubs and trigger factory runs only when unit economics pencil out.',
    image: '/images/3d_millet_pouch.jpg',
    imageAlt: 'Sample product pouch for whole-order pre-order batch dispatch',
    icon: 'dispatch',
    chartTitle: 'Hub Carton Fill',
    chartBadge: '445 / 500 Packs',
    ctaLabel: 'Open product batch',
    ctaHref: '/studies/study-millet-60g',
    metrics: [
      { label: 'Pre-order units', value: '445 / 500' },
      { label: 'Pack price', value: '₹490' },
      { label: 'Dispatch hubs', value: '4 Zones' },
    ],
  },
  {
    id: 'batch-ledgers',
    eyebrow: 'Live Batch Ledgers · GST Ready',
    title: 'Track demand velocity, receipts, and escrow releases.',
    description:
      'Inspect variant acceptance, automated buyer receipts, and 18% GST-compliant settlement from one calm workspace.',
    image: '/images/3d_analytics_prism.jpg',
    imageAlt: '3D obsidian and smoked glass batch analytics prism',
    icon: 'ledger',
    chartTitle: 'Tier & Variant Split',
    chartBadge: '₹69,580 · 142 Lots',
    ctaLabel: 'Inspect batch ledger',
    ctaHref: '/examples',
    metrics: [
      { label: 'GST billing', value: '18% Ready' },
      { label: 'Receipt proof', value: 'Instant' },
      { label: 'Audit log', value: 'Immutable' },
    ],
  },
  {
    id: 'buyer-network',
    eyebrow: 'BYOA & Verified Buyers · Pan-India',
    title: 'Bring your waitlist or tap verified pre-order cohorts.',
    description:
      'Run BYOA pre-order batches at a ₹499 setup fee or expand reach using HunchLabs verified early-adopter panels.',
    image: '/images/3d_audience_nodes.jpg',
    imageAlt: 'Connected nodes representing regional buyer cohorts and distribution zones',
    icon: 'network',
    chartTitle: 'Cohort Conversion',
    chartBadge: '51.7% Escrow Backed',
    ctaLabel: 'Browse open products',
    ctaHref: '/studies',
    metrics: [
      { label: 'BYOA setup', value: '₹499' },
      { label: 'Coverage', value: 'Pan-India' },
      { label: 'Buyer escrow', value: '100% Backed' },
    ],
  },
  {
    id: 'tenant-security',
    eyebrow: 'Session & Role Boundaries',
    title: 'Protected workspaces with strict RBAC and OTP checks.',
    description:
      'Every seller organisation enforces role-scoped permissions across Batch Managers, Analysts, and Escrow Approvers.',
    image: '/images/3d_security_vault.jpg',
    imageAlt: '3D security vault illustrating tenant and escrow boundary protection',
    icon: 'security',
    chartTitle: 'OTP & RBAC Telemetry',
    chartBadge: '99.98% · 142ms',
    ctaLabel: 'Read case methodology',
    ctaHref: '/methodology',
    metrics: [
      { label: 'Verification', value: '6-digit OTP' },
      { label: 'Role scope', value: 'RBAC' },
      { label: 'Session guard', value: 'Supabase' },
    ],
  },
];

function SlideIcon({ kind }: { kind: ProductSlide['icon'] }) {
  const cls = 'w-3.5 h-3.5 text-[#FF6B6B] shrink-0';
  switch (kind) {
    case 'vault':
      return <ShieldCheck className={cls} aria-hidden="true" />;
    case 'dispatch':
      return <PackageCheck className={cls} aria-hidden="true" />;
    case 'ledger':
      return <BarChart3 className={cls} aria-hidden="true" />;
    case 'network':
      return <Users className={cls} aria-hidden="true" />;
    case 'security':
      return <Lock className={cls} aria-hidden="true" />;
  }
}

function BatchCapitalChart() {
  const gradientId = useId();
  const points = [
    { day: 'D1', x: 24, y: 66 },
    { day: 'D3', x: 66, y: 56 },
    { day: 'D5', x: 108, y: 46 },
    { day: 'D7', x: 150, y: 36 },
    { day: 'D10', x: 192, y: 26 },
    { day: 'D12', x: 234, y: 18 },
    { day: 'D14', x: 274, y: 12 },
  ];

  const linePath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1]!.x} 72 L ${points[0]!.x} 72 Z`;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-title text-title-md text-[#F5F5F7] tabular-nums">₹2,18,500</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#2E7D32]/25 px-1.5 py-0.5 font-label text-[11px] text-[#4ADE80] tabular-nums">
          <TrendingUp className="w-3 h-3" aria-hidden="true" />
          <span>87.4%</span>
        </span>
      </div>

      <svg
        viewBox="0 0 286 84"
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="14-day cumulative batch capital chart reaching ₹2,18,500 out of ₹2,50,000 target"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E53935" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#E53935" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        <line
          x1="24"
          y1="8"
          x2="278"
          y2="8"
          stroke="rgba(255,107,107,0.45)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <line x1="24" y1="40" x2="278" y2="40" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        <line x1="24" y1="72" x2="278" y2="72" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />

        <text x="18" y="11" textAnchor="end" className="fill-[#FF6B6B] text-[8px]">
          2.5L
        </text>
        <text x="18" y="74" textAnchor="end" className="fill-[#B7B9BE] text-[8px]">
          ₹0
        </text>

        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((p, idx) => {
          const isLast = idx === points.length - 1;
          return (
            <g key={p.day}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isLast ? 3.5 : 2}
                fill={isLast ? '#FF6B6B' : '#121418'}
                stroke="#E53935"
                strokeWidth="1.5"
              />
              <text x={p.x} y="82" textAnchor="middle" className="fill-[#B7B9BE] text-[8px]">
                {p.day}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function DispatchHubsChart() {
  const hubs = [
    { zone: 'BLR', cartons: 168, pct: 94 },
    { zone: 'BOM', cartons: 132, pct: 88 },
    { zone: 'DEL', cartons: 94, pct: 78 },
    { zone: 'HYD', cartons: 51, pct: 64 },
  ];

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-title text-title-md text-[#F5F5F7] tabular-nums">445 / 500 packs</span>
        <span className="font-label text-[11px] text-[#FF6B6B] tabular-nums">89% MOQ</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {hubs.map((hub) => (
          <div key={hub.zone} className="flex items-center gap-2 font-label text-[11px]">
            <span className="w-8 text-[#F5F5F7]">{hub.zone}</span>
            <div className="relative flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-[#C62828]" style={{ width: `${hub.pct}%` }} />
              <span aria-hidden="true" className="absolute inset-y-0 left-[75%] w-px bg-white/60" />
            </div>
            <span className="w-8 text-right text-[#D0D2D8] tabular-nums">{hub.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BatchLedgersChart() {
  const tiers = [
    { tier: '₹490', pct: 58, primary: true },
    { tier: '₹940', pct: 30, primary: true },
    { tier: '₹2,250', pct: 12, primary: false },
  ];

  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const variantADash = 0.71 * circumference;

  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 flex flex-col gap-1.5">
        {tiers.map((row) => (
          <div key={row.tier} className="flex items-center gap-2 font-label text-[11px]">
            <span className="w-11 text-[#F5F5F7] tabular-nums">{row.tier}</span>
            <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full ${row.primary ? 'bg-[#C62828]' : 'bg-white/40'}`}
                style={{ width: `${row.pct}%` }}
              />
            </div>
            <span className="w-7 text-right text-[#D0D2D8] tabular-nums">{row.pct}%</span>
          </div>
        ))}
      </div>

      <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
        <svg
          viewBox="0 0 54 54"
          className="w-14 h-14 -rotate-90"
          role="img"
          aria-label="Variant A leads with 71% acceptance versus Variant B at 29%"
        >
          <circle cx="27" cy="27" r={radius} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="6" />
          <circle
            cx="27"
            cy="27"
            r={radius}
            fill="none"
            stroke="#E53935"
            strokeWidth="6"
            strokeDasharray={`${variantADash} ${circumference}`}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute font-label text-[11px] font-semibold text-[#F5F5F7] tabular-nums">
          71%
        </span>
      </div>
    </div>
  );
}

function CohortFunnelChart() {
  const stages = [
    { label: 'Invited', count: '1,240', pct: 100 },
    { label: 'Qualified', count: '860', pct: 69 },
    { label: 'Escrow', count: '445', pct: 52 },
  ];

  const sparkline = 'M 2 22 L 22 18 L 42 19 L 62 12 L 82 9 L 102 4';

  return (
    <div className="flex flex-col gap-1.5">
      {stages.map((stage) => (
        <div key={stage.label} className="flex items-center gap-2 font-label text-[11px]">
          <span className="w-14 text-[#F5F5F7]">{stage.label}</span>
          <div className="flex-1 h-2 rounded-sm bg-white/10 overflow-hidden">
            <div className="h-full bg-[#C62828] rounded-sm" style={{ width: `${stage.pct}%` }} />
          </div>
          <span className="w-10 text-right text-[#D0D2D8] tabular-nums">{stage.count}</span>
        </div>
      ))}
      <div className="flex items-center justify-between pt-1 border-t border-white/10">
        <span className="font-label text-[11px] text-[#FF6B6B] tabular-nums">+31% conv.</span>
        <svg viewBox="0 0 106 26" className="w-20 h-5" aria-hidden="true">
          <path
            d={sparkline}
            fill="none"
            stroke="#E53935"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}

function SecurityTelemetryChart() {
  const latencyPath =
    'M 6 30 L 34 26 L 62 28 L 90 22 L 118 24 L 146 18 L 174 20 L 202 15 L 230 17 L 258 13';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between font-label text-[11px]">
        <span className="text-[#D0D2D8]">OTP p95</span>
        <span className="text-[#F5F5F7] tabular-nums">142 ms · 0 breaches</span>
      </div>
      <svg
        viewBox="0 0 264 36"
        className="w-full h-9"
        role="img"
        aria-label="24-hour OTP verification latency holding steady around 142 milliseconds"
      >
        <line x1="6" y1="12" x2="258" y2="12" stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />
        <path
          d={latencyPath}
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="258" cy="13" r="3" fill="#FF6B6B" />
      </svg>
      <div className="flex items-center justify-between font-label text-[10px] text-[#FF6B6B]">
        <span>Batch Mgr · Scoped</span>
        <span>Escrow · 2FA</span>
      </div>
    </div>
  );
}

const SLIDE_CHARTS: Record<ProductSlide['id'], () => ReactNode> = {
  'batch-capital': () => <BatchCapitalChart />,
  'whole-order-dispatch': () => <DispatchHubsChart />,
  'batch-ledgers': () => <BatchLedgersChart />,
  'buyer-network': () => <CohortFunnelChart />,
  'tenant-security': () => <SecurityTelemetryChart />,
};

function renderSlideChart(id: string): ReactNode {
  const fn = SLIDE_CHARTS[id];
  return fn ? fn() : <BatchCapitalChart />;
}

export interface AuthProductCarouselProps {
  initialSlide?: number;
  intervalMs?: number;
}

const DEFAULT_SLIDE_INTERVAL_MS = 4000;

export function AuthProductCarousel({
  initialSlide = 0,
  intervalMs = DEFAULT_SLIDE_INTERVAL_MS,
}: AuthProductCarouselProps) {
  const safeInitial = ((initialSlide % SLIDES.length) + SLIDES.length) % SLIDES.length;
  const [activeIndex, setActiveIndex] = useState(safeInitial);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(media.matches);
    queueMicrotask(sync);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || reducedMotion) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeIndex, intervalMs, reducedMotion]);

  const current = SLIDES[activeIndex] ?? SLIDES[0]!;

  function selectSlide(nextIndex: number) {
    setActiveIndex(nextIndex);
  }

  function goPrev() {
    selectSlide((activeIndex - 1 + SLIDES.length) % SLIDES.length);
  }

  function goNext() {
    selectSlide((activeIndex + 1) % SLIDES.length);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      goNext();
    }
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="HunchLabs product showcase"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="relative flex-1 h-full min-h-[480px] lg:min-h-screen w-full overflow-hidden rounded-lg lg:rounded-none border lg:border-0 border-slate bg-[#08090B] flex flex-col justify-between p-gutter-md md:p-gutter-lg lg:p-gutter-xl gap-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
    >
      {/* Full-Height Product Visual Background */}
      <img
        key={current.id}
        src={current.image}
        alt={current.imageAlt}
        className="absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-surface-enter"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#08090B]/95 via-[#08090B]/30 to-[#08090B]/45"
      />

      {/* Top Row: Eyebrow + Prev/Next Controls */}
      <div className="relative z-10 flex items-start justify-between gap-gutter-sm">
        <div className="inline-flex items-center gap-gutter-xs rounded-full border border-white/15 bg-[#08090B]/70 backdrop-blur-md px-3 py-1 font-label text-label-sm text-[#FF6B6B] uppercase tracking-wider">
          <SlideIcon kind={current.icon} />
          <span>{current.eyebrow}</span>
        </div>

        <div className="flex items-center gap-gutter-xs shrink-0">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous product slide"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-white/15 bg-[#08090B]/70 backdrop-blur-md text-[#F5F5F7] hover:border-[#FF6B6B]/70 hover:text-[#FF6B6B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next product slide"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-white/15 bg-[#08090B]/70 backdrop-blur-md text-[#F5F5F7] hover:border-[#FF6B6B]/70 hover:text-[#FF6B6B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Small Frosted Graph / Performance Overlay on top of Product */}
      <div className="relative z-10 w-full max-w-[300px] sm:max-w-[320px] rounded-md border border-white/15 bg-[#08090B]/72 backdrop-blur-md p-3 red-edge-top shadow-[0_16px_40px_-12px_rgba(0,0,0,0.85)] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/10">
          <span className="font-label text-[11px] font-medium text-[#F5F5F7]">
            {current.chartTitle}
          </span>
          <span className="font-label text-[10px] text-[#B7B9BE]">Live overlay</span>
        </div>
        {renderSlideChart(current.id)}
      </div>

      {/* Bottom Product Narrative + Case Study / Product Button + Compact Metrics Overlay */}
      <div className="relative z-10 mt-auto flex flex-col gap-gutter-sm max-w-xl">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-title-lg md:text-headline-md text-[#F5F5F7] text-balance">
            {current.title}
          </h2>
          <p className="font-body text-body-md text-[#D0D2D8] leading-relaxed">
            {current.description}
          </p>
        </div>

        <div>
          <Link
            href={current.ctaHref}
            className="inline-flex items-center gap-1.5 rounded-full bg-dark-primary text-dark-on-primary px-4 py-2 font-label text-label-sm hover:bg-signal-red transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red"
          >
            <span>{current.ctaLabel}</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-gutter-xs sm:gap-gutter-sm">
          {current.metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-sm bg-[#08090B]/75 backdrop-blur-md border border-white/15 px-2.5 py-2 flex flex-col gap-0.5"
            >
              <span className="font-label text-[11px] text-[#B7B9BE] truncate">
                {metric.label}
              </span>
              <span className="font-title text-title-md text-[#F5F5F7] tabular-nums truncate">
                {metric.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
