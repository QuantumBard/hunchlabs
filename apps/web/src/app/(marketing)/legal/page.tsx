import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { Card } from '@hunchlabs/ui';
import { MarketingShell } from '@/components/marketing-shell';

export default function LegalPage() {
  return (
    <MarketingShell>
      <section className="py-section-sm md:py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* Sticky Desktop ToC / Collapsible Mobile Index */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            <details className="lg:hidden rounded-md bg-carbon border border-slate p-gutter-md mb-gutter-md">
              <summary className="font-title text-title-md text-cloud cursor-pointer list-none flex items-center justify-between">
                <span>Document index</span>
                <ChevronDown className="w-5 h-5 text-muted" aria-hidden="true" />
              </summary>
              <nav aria-label="Legal sections mobile" className="mt-gutter-md flex flex-col gap-gutter-xs border-t border-slate pt-gutter-sm">
                <a href="#terms" className="py-1 font-body text-body-md text-muted hover:text-cloud">
                  1. Terms of Service
                </a>
                <a href="#decision-support" className="py-1 font-body text-body-md text-muted hover:text-cloud">
                  2. Batch Capital &amp; Whole-Order Policy
                </a>
                <a href="#privacy" className="py-1 font-body text-body-md text-muted hover:text-cloud">
                  3. Privacy Policy
                </a>
                <a href="#respondent-consent" className="py-1 font-body text-body-md text-muted hover:text-cloud">
                  4. Buyer Pre-Order &amp; Refund Terms
                </a>
              </nav>
            </details>

            <div className="hidden lg:flex flex-col rounded-md bg-gradient-to-b from-carbon to-obsidian border border-slate red-edge-top shadow-[0_20px_48px_-14px_rgba(0,0,0,0.9)] overflow-hidden">
              <img
                src="/images/3d_security_vault.jpg"
                alt="3D security and escrow vault"
                className="w-full h-36 object-cover"
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs border-b border-slate pb-gutter-md">
                  <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">
                    Policy templates
                  </span>
                  <span className="font-label text-label-sm text-muted tabular-nums">
                    Version v1.0-draft · Updated 2026-12-14
                  </span>
                </div>
                <nav aria-label="Legal sections" className="flex flex-col gap-gutter-sm">
                  <a href="#terms" className="font-label text-label-lg text-cloud hover:text-accent-red">
                    1. Terms of Service
                  </a>
                  <a href="#decision-support" className="font-label text-label-lg text-muted hover:text-cloud">
                    2. Batch Capital &amp; Whole-Order Policy
                  </a>
                  <a href="#privacy" className="font-label text-label-lg text-muted hover:text-cloud">
                    3. Privacy Policy
                  </a>
                  <a href="#respondent-consent" className="font-label text-label-lg text-muted hover:text-cloud">
                    4. Buyer Pre-Order &amp; Refund Terms
                  </a>
                </nav>
                <div className="border-t border-slate pt-gutter-md">
                  <Link
                    href="/faq#contact-form-section"
                    className="font-label text-label-sm text-accent-red hover:text-cloud"
                  >
                    Questions? Contact compliance desk →
                  </Link>
                </div>
              </div>
            </div>
          </aside>

          {/* Content Column */}
          <article className="lg:col-span-8 max-w-[740px] flex flex-col gap-gutter-xl">
            <header className="flex flex-col gap-gutter-sm border-b border-slate pb-gutter-lg">
              <span className="font-label text-label-sm text-muted tabular-nums">
                Version v1.0-draft · Last updated: 2026-12-14
              </span>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud">
                Terms, Escrow &amp; Whole-Order Dispatch Policy
              </h1>
              <p className="font-body text-body-lg text-muted">
                Plain-language policy templates governing seller pre-order setups, Assured Batch
                Capital thresholds, whole-order dispatch schedules, and buyer protections.
              </p>
            </header>

            <section id="terms" className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">1. Terms of Service</h2>
              <p className="font-body text-body-md text-muted">
                These Terms govern your access to the HunchLabs pre-order setup platform, batch
                threshold builder, and dispatch workspace. By listing a product batch, sellers
                confirm that all SKUs, product specs, pre-order values, and lead times are accurate
                and lawful.
              </p>
              <p className="font-body text-body-md text-muted">
                Own-buyer and network-backed pre-order batches are quoted in INR with applicable 18%
                GST. Quotes and batch terms lock once accepted and unused escrow balances settle
                under our published refund rules.
              </p>
            </section>

            <Card id="decision-support" variant="elevated" redEdge className="border-accent-red/50 flex flex-col gap-gutter-sm">
              <h2 className="font-title text-title-lg text-cloud">
                2. Batch Capital &amp; Whole-Order Policy
              </h2>
              <p className="font-body text-body-md text-cloud">
                HunchLabs establishes a seller&apos;s Assured Batch Capital threshold from verified
                pre-order value before first-batch production and whole-order dispatch begin.
              </p>
              <p className="font-body text-body-md text-muted">
                Assured Batch Capital represents the aggregate escrow-backed pre-order value
                committed by buyers for the seller&apos;s first production batch—not a third-party
                insurance policy or guaranteed post-batch demand.
              </p>
            </Card>

            <section id="privacy" className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">3. Privacy Policy</h2>
              <p className="font-body text-body-md text-muted">
                We collect only the seller account, GSTIN billing, SKU specification, and buyer
                dispatch details required to operate your pre-order batches. Buyer contact and UPI
                refund identifiers stay protected and are released for fulfilment only once the batch
                reaches Assured Batch Capital and enters whole-order dispatch.
              </p>
              <p className="font-body text-body-md text-muted">
                To request data export or deletion, contact our privacy desk via the{' '}
                <Link href="/faq#contact-form-section" className="text-accent-red underline">
                  Contact form
                </Link>
                .
              </p>
            </section>

            <section id="respondent-consent" className="flex flex-col gap-gutter-md pb-gutter-xl">
              <h2 className="font-title text-title-lg text-cloud">
                4. Buyer Pre-Order &amp; Refund Terms
              </h2>
              <p className="font-body text-body-md text-muted">
                Before confirming any pre-order, buyers see the product batch details, unit
                pre-order value, Assured Batch Capital target, expected whole-order dispatch window,
                and refund terms. If the seller&apos;s batch does not reach its Assured Batch
                Capital threshold by the cutoff date, buyer commitments are refunded cleanly.
              </p>
            </section>
          </article>
        </div>
      </section>
    </MarketingShell>
  );
}
