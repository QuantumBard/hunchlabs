import type { Metadata } from 'next';

/**
 * Site-wide constants and approved generic copy for public pages (Plan 03 §3.5, §3.6, §6.1, §13).
 *
 * Rules:
 * - Generic surfaces (marketing pages, ads, generic emails) use ONLY the generic sentences below.
 *   Batch pages render numbers from that batch's own terms (`releasePolicy`), never from here.
 * - The numbers mirror the code defaults in `packages/config/src/env.ts` (commerce policy);
 *   `apps/web/tests/growth/site-constants.test.ts` fails if they drift.
 * - Banned wording (Plan 03 §3.4, §10.1) is enforced by `apps/web/tests/growth/copy-guard.test.ts`.
 */

export const SITE_NAME = 'HunchLabs';

/** Canonical origin (Plan 01 §10.3; `<domain>` is a founder decision, D-1). */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_BASE_URL ?? 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function absoluteUrl(path = '/'): string {
  return `${siteUrl()}${path.startsWith('/') ? path : `/${path}`}`;
}

export const DEFAULT_TITLE = 'HunchLabs — All-or-nothing pre-orders for Indian makers | Pre-sell your first batch';
export const DEFAULT_DESCRIPTION =
  "Pre-sell your product's first production batch in INR with UPI. Make it only when your batch goal is met. Automatic refunds if it isn't. Built for Indian D2C makers.";

/** Pricing (Plan 03 §6.1 = Plan 02 D-3). Mirrors PLATFORM_COMMISSION_BPS / GST_ON_PLATFORM_FEE_BPS. */
export const PRICING = {
  successFeeBps: 600,
  gstOnFeeBps: 1800,
  buyerFeeRupees: 0,
  /** Founding Makers (first 10): 0% on their first batch, as a fee credit. */
  foundingMakerCount: 10,
  /** Founding 50 (next 40): 0% on the first ₹50,000 of dispatched value. */
  founding50Count: 40,
  founding50WaiverRupees: 50_000,
} as const;

/** Default release policy for a NEW seller (Plan 02 D-2/§6.4). Mirrors RELEASE_* defaults. */
export const DEFAULT_RELEASE = {
  advanceMaxBps: 3000,
  dispatchBps: 6000,
  holdbackBps: 1000,
  /** Mirrors BUYER_PROTECTION_CAP_MINOR (₹5,000). */
  buyerProtectionCapRupees: 5_000,
} as const;

export const pct = (bps: number): string => `${bps / 100}%`;

const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const formatInr = (rupees: number): string => INR.format(rupees);

/**
 * Worked examples (Plan 03 §13 #10, Plan 02 C-4/C-15). Each is internally consistent:
 * - FIRST_BATCH: a realistic first batch for a NEW seller (inside the new-seller limit).
 * - ESTABLISHED: Plan 02's worked example; only for sellers past their first on-time batch.
 * Never state the seller limit itself on marketing pages (Plan 03 §3.6).
 */
export const EXAMPLES = {
  firstBatch: { units: 200, unitPriceRupees: 450, goalRupees: 90_000, advanceRupees: 27_000, label: 'Example' },
  established: { units: 500, unitPriceRupees: 490, goalRupees: 245_000, label: 'Example: established seller' },
} as const;

/** Approved generic sentences (Plan 03 §3.5, §3.6, §10.2). Use verbatim on generic surfaces. */
export const COPY = {
  heroH1: 'Pre-sell your first batch before you make it.',
  heroSub:
    "Set a batch goal, share your pre-order page on WhatsApp and Instagram, and start production only when the goal is met. If it isn't, every buyer gets an automatic refund.",
  primaryCta: 'Plan my first batch',
  prelaunchCta: 'Join the Founding Makers waitlist',
  secondaryCta: 'See a sample batch page',
  buyerStrapline: "Small-batch. Made only if it fills. Refunded if it doesn't.",
  categoryName: 'all-or-nothing pre-orders',
  categoryShort: 'batch pre-orders',
  pricingLine: 'Free until your batch fills. Then 6% all-in, only on the orders you dispatch.',
  pricingDetail:
    "6% of dispatched pre-order value, plus GST at 18% on our fee, with payment processing included. No fee for buyers. Nothing if your batch doesn't fill.",
  gstLine: "GST on the product as applicable to its HSN code (set by the seller). GST at 18% applies only to HunchLabs' fee.",
  cashBeforeCostHeadline: "Up to 30% of your goal, as soon as it's met, to pay your supplier.",
  cashBeforeCostFootnote: 'Against a verified supplier order. The rest is paid when you ship.',
  cashBeforeCostGeneric:
    'When your goal is met, draw up to 30% to pay your supplier against a verified order. The rest comes when you ship.',
  refundGeneric: "Automatic full refund if the batch goal isn't met.",
  refundMethodGeneric: "Automatic refund to your original payment method if the goal isn't met.",
  holdGeneric:
    "Your payment is held by our RBI-regulated payment partner, never by HunchLabs, and refunded automatically if the goal isn't met.",
  dispatchGeneric: 'Every batch shows its ships-by date before you pay.',
  buyerProtectionGeneric: 'Buyer Protection on every advance, up to ₹5,000 per pre-order.',
  buyerProtectionNote: 'A capped refund commitment from HunchLabs, not insurance.',
  batchTermsNote: "Each batch page shows that batch's own refund timing, ships-by dates and payout terms before you pay.",
  noBuyerNetwork: 'Share your pre-order page with your customers.',
} as const;

export type CategoryAvailability = 'pilot' | 'beta' | 'later';

export interface MarketingCategory {
  id: string;
  title: string;
  examples: string;
  availability: CategoryAvailability;
  availabilityLabel: string;
  note: string;
  image: string;
}

/**
 * Launch categories (joint decision D8 / Plan 02 D-9, C-3). Hardware, B2B, apps/SaaS and services
 * are not offered in 2027.
 */
export const CATEGORIES: readonly MarketingCategory[] = [
  {
    id: 'packaged-food',
    title: 'Shelf-stable packaged food & beverages',
    examples: 'Snacks, spreads, shelf-stable beverages',
    availability: 'pilot',
    availabilityLabel: 'Open in the pilot',
    note: 'Shelf-stable only, because buyers wait for the batch to be made. Your FSSAI number is shown on the batch page.',
    image: '/images/cat_food_snacks.jpg',
  },
  {
    id: 'fashion-apparel',
    title: 'Fashion & apparel',
    examples: 'Capsule drops and small-batch runs',
    availability: 'pilot',
    availabilityLabel: 'Pilot: up to 2 makers',
    note: 'A small number of apparel drops join the pilot. Size-wise tiers state their real limits.',
    image: '/images/cat_fashion_apparel.jpg',
  },
  {
    id: 'home-lifestyle',
    title: 'Home & lifestyle (non-electrical)',
    examples: 'Ceramics, textiles, kitchen and decor',
    availability: 'beta',
    availabilityLabel: 'Coming at public beta',
    note: 'Non-electrical products only.',
    image: '/images/cat_home_lifestyle.jpg',
  },
  {
    id: 'personal-care',
    title: 'Personal care',
    examples: 'Soaps, skincare and haircare',
    availability: 'later',
    availabilityLabel: 'Coming later (not before Q2 2027)',
    note: 'Needs the right manufacturing licence and careful claims, so it opens after the beta.',
    image: '/images/cat_personal_care.jpg',
  },
] as const;

export interface PageMetadataInput {
  /** Short page title; the root layout appends "| HunchLabs". */
  title: string;
  description: string;
  /** Canonical path, e.g. `/pricing`. */
  path: string;
  noindex?: boolean;
  /** Absolute or root-relative OG image; defaults to the site card. */
  image?: string;
  imageAlt?: string;
}

/** Per-page metadata with canonical URL, Open Graph and Twitter cards (Plan 03 G12). */
export function pageMetadata(input: PageMetadataInput): Metadata {
  const image = input.image ?? '/og';
  const imageAlt = input.imageAlt ?? 'HunchLabs: all-or-nothing pre-orders for Indian makers';
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: input.path },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      locale: 'en_IN',
      url: input.path,
      title: input.title,
      description: input.description,
      images: [{ url: image, width: 1200, height: 630, alt: imageAlt }],
    },
    twitter: { card: 'summary_large_image', title: input.title, description: input.description, images: [image] },
    ...(input.noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

/** Public, indexable marketing routes (sitemap + copy guard). Internal pages are excluded. */
export const MARKETING_ROUTES = [
  { path: '/', changeFrequency: 'weekly', priority: 1 },
  { path: '/how-it-works', changeFrequency: 'monthly', priority: 0.9 },
  { path: '/pricing', changeFrequency: 'monthly', priority: 0.9 },
  { path: '/for-buyers', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/use-cases', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/examples', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/methodology', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/faq', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/waitlist', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/legal', changeFrequency: 'yearly', priority: 0.3 },
] as const;

/** Grievance and nodal officers (CP E-Com Rules; Plan 03 §10.3). FOUNDER: fill before launch. */
export const LEGAL_CONTACTS = {
  grievanceOfficer: {
    name: '[FOUNDER TO FILL: grievance officer name]',
    email: '[FOUNDER TO FILL: grievance email]',
    phone: '[FOUNDER TO FILL: grievance phone]',
  },
  nodalOfficer: {
    name: '[FOUNDER TO FILL: nodal officer name]',
    email: '[FOUNDER TO FILL: nodal officer email]',
  },
  legalEntity: '[FOUNDER TO FILL: registered legal entity name, CIN]',
  registeredAddress: '[FOUNDER TO FILL: registered office address]',
} as const;

/** Public support contact (FAQ, legal). FOUNDER: fill before launch. */
export const SUPPORT_CONTACT = {
  email: '[FOUNDER TO FILL: support email]',
  hours: '[FOUNDER TO FILL: support hours, e.g. Mon–Sat, 10:00–18:00 IST]',
} as const;
