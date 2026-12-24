import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { Card } from '@hunchlabs/ui';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { COPY, LEGAL_CONTACTS, SUPPORT_CONTACT, pageMetadata } from '../_lib/site';

export const metadata: Metadata = pageMetadata({
  title: 'Terms, policies and grievance contact',
  description:
    'How HunchLabs pre-orders work as purchases, how payments and refunds are handled, fees and GST, privacy, and how to reach our grievance and nodal officers.',
  path: '/legal',
});

const SECTIONS = [
  { id: 'terms', label: '1. Terms of service (summary)' },
  { id: 'preorders', label: '2. How pre-orders work' },
  { id: 'payments', label: '3. Payments and refunds' },
  { id: 'fees', label: '4. Fees and GST' },
  { id: 'privacy', label: '5. Privacy' },
  { id: 'grievance', label: '6. Grievance and nodal officers' },
  { id: 'company', label: '7. Company details' },
] as const;

function Placeholder({ children }: { children: string }) {
  return (
    <span className="inline-block rounded-sm border border-dashed border-accent-red/70 bg-primary-container/40 px-1.5 py-0.5 font-label text-label-sm text-on-primary-container">
      {children}
    </span>
  );
}

export default function LegalPage() {
  return (
    <>
      <TrackPageView pageType="legal" />
      <section className="py-section-sm md:py-section-lg px-gutter-md md:px-gutter-xl">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* Table of contents */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            <details className="lg:hidden rounded-md bg-carbon border border-slate p-gutter-md mb-gutter-md">
              <summary className="font-title text-title-md text-cloud cursor-pointer list-none flex items-center justify-between">
                <span>On this page</span>
                <ChevronDown className="w-5 h-5 text-muted" aria-hidden="true" />
              </summary>
              <nav aria-label="Policy sections (mobile)" className="mt-gutter-md flex flex-col gap-gutter-xs border-t border-slate pt-gutter-sm">
                {SECTIONS.map((section) => (
                  <a key={section.id} href={`#${section.id}`} className="py-1 font-body text-body-md text-muted hover:text-cloud">
                    {section.label}
                  </a>
                ))}
              </nav>
            </details>

            <Card variant="elevated" redEdge className="hidden lg:flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs border-b border-slate pb-gutter-md">
                <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Policies</span>
                <span className="font-label text-label-sm text-muted tabular-nums">
                  Draft for legal review · Updated 24 Dec 2026
                </span>
              </div>
              <nav aria-label="Policy sections" className="flex flex-col gap-gutter-sm">
                {SECTIONS.map((section) => (
                  <a key={section.id} href={`#${section.id}`} className="font-label text-label-lg text-muted hover:text-cloud">
                    {section.label}
                  </a>
                ))}
              </nav>
            </Card>
          </aside>

          {/* Content */}
          <article className="lg:col-span-8 max-w-[740px] flex flex-col gap-gutter-xl">
            <header className="flex flex-col gap-gutter-sm border-b border-slate pb-gutter-lg">
              <span className="font-label text-label-sm text-muted tabular-nums">
                Draft for legal review · Last updated 24 Dec 2026
              </span>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud">
                Terms, policies and grievance contact
              </h1>
              <p className="font-body text-body-lg text-muted">
                A plain-language summary of how HunchLabs works. The full Terms of Service and Privacy Notice you accept
                when you create an account take precedence over this summary.
              </p>
            </header>

            <section id="terms" className="scroll-mt-28 flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">1. Terms of service (summary)</h2>
              <p className="font-body text-body-md text-muted">
                HunchLabs is a marketplace where makers list a production batch of a product and buyers pre-order it.
                Makers confirm that their product details, prices, licences (for example FSSAI for food) and ships-by
                dates are accurate and lawful, and that they hold the licences their category needs before taking
                pre-orders.
              </p>
              <p className="font-body text-body-md text-muted">
                HunchLabs reviews each batch before it goes live. Once buyers can pay, a batch’s terms are locked: the
                goal, cutoff, prices, delivery areas, ships-by window and payout terms shown on its page apply to every
                buyer of that batch.
              </p>
            </section>

            <section id="preorders" className="scroll-mt-28 flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">2. How pre-orders work</h2>
              <p className="font-body text-body-md text-muted">
                A pre-order is a purchase of goods for future delivery, at the price shown on the batch page. It is not a
                loan to the maker, and it gives the buyer no ownership of the batch or any part of its sales.
              </p>
              <p className="font-body text-body-md text-muted">
                A batch is made only if paid pre-orders reach its goal by the cutoff. If the goal isn’t met, the batch is
                not made and every buyer gets a full refund. If a batch doesn’t ship by the deadline on its page, buyers
                can get a full refund. If a maker proposes a new ships-by date, each buyer can choose to wait or take a
                refund.
              </p>
            </section>

            <Card id="payments" variant="elevated" redEdge className="scroll-mt-28 flex flex-col gap-gutter-sm">
              <h2 className="font-title text-title-lg text-cloud">3. Payments and refunds</h2>
              <p className="font-body text-body-md text-cloud">{COPY.holdGeneric}</p>
              <p className="font-body text-body-md text-muted">
                {COPY.refundMethodGeneric} Refunds start automatically; buyers don’t need to request them. {COPY.batchTermsNote}
              </p>
              <p className="font-body text-body-md text-muted">
                {COPY.buyerProtectionGeneric} {COPY.buyerProtectionNote}
              </p>
            </Card>

            <section id="fees" className="scroll-mt-28 flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">4. Fees and GST</h2>
              <p className="font-body text-body-md text-muted">
                {COPY.pricingLine} {COPY.pricingDetail}
              </p>
              <p className="font-body text-body-md text-muted">{COPY.gstLine}</p>
              <p className="font-body text-body-md text-muted">
                Where the law requires it, HunchLabs withholds TCS and TDS from maker payouts and reports them, so they
                are credited to the maker.
              </p>
            </section>

            <section id="privacy" className="scroll-mt-28 flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-cloud">5. Privacy</h2>
              <p className="font-body text-body-md text-muted">
                We collect the details needed to run your account and orders: your phone number or email, delivery
                address for orders, and, for makers, business and payout details for verification. A maker receives a
                buyer’s delivery details only to fulfil that buyer’s order.
              </p>
              <p className="font-body text-body-md text-muted">
                Marketing messages need your separate, unticked opt-in for each purpose and channel, and you can withdraw
                it at any time from your account. Our product analytics use pseudonymous ids, not your name, phone number
                or email.
              </p>
              <p className="font-body text-body-md text-muted">
                To access, correct or delete your data, write to us at <Placeholder>{SUPPORT_CONTACT.email}</Placeholder>{' '}
                or contact the grievance officer below.
              </p>
            </section>

            <Card id="grievance" className="scroll-mt-28 flex flex-col gap-gutter-md border-accent-red/50">
              <h2 className="font-title text-title-lg text-cloud">6. Grievance and nodal officers</h2>
              <p className="font-body text-body-md text-muted">
                Complaints about an order, a maker, a refund or your data can be sent to our grievance officer. We
                acknowledge every complaint within 48 hours and resolve it within one month of receipt.
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-[max-content_1fr] gap-x-gutter-lg gap-y-gutter-xs font-body text-body-md">
                <dt className="text-muted">Grievance officer</dt>
                <dd className="text-cloud">
                  <Placeholder>{LEGAL_CONTACTS.grievanceOfficer.name}</Placeholder>
                </dd>
                <dt className="text-muted">Email</dt>
                <dd className="text-cloud">
                  <Placeholder>{LEGAL_CONTACTS.grievanceOfficer.email}</Placeholder>
                </dd>
                <dt className="text-muted">Phone</dt>
                <dd className="text-cloud">
                  <Placeholder>{LEGAL_CONTACTS.grievanceOfficer.phone}</Placeholder>
                </dd>
                <dt className="text-muted">Nodal officer</dt>
                <dd className="text-cloud">
                  <Placeholder>{LEGAL_CONTACTS.nodalOfficer.name}</Placeholder>
                </dd>
                <dt className="text-muted">Nodal officer email</dt>
                <dd className="text-cloud">
                  <Placeholder>{LEGAL_CONTACTS.nodalOfficer.email}</Placeholder>
                </dd>
              </dl>
              <p className="font-label text-label-sm text-muted">
                Each batch page also lists that maker’s own grievance contact.
              </p>
            </Card>

            <section id="company" className="scroll-mt-28 flex flex-col gap-gutter-md pb-gutter-xl">
              <h2 className="font-title text-title-lg text-cloud">7. Company details</h2>
              <dl className="grid grid-cols-1 sm:grid-cols-[max-content_1fr] gap-x-gutter-lg gap-y-gutter-xs font-body text-body-md">
                <dt className="text-muted">Operated by</dt>
                <dd className="text-cloud">
                  <Placeholder>{LEGAL_CONTACTS.legalEntity}</Placeholder>
                </dd>
                <dt className="text-muted">Registered office</dt>
                <dd className="text-cloud">
                  <Placeholder>{LEGAL_CONTACTS.registeredAddress}</Placeholder>
                </dd>
                <dt className="text-muted">Support</dt>
                <dd className="text-cloud">
                  <Placeholder>{SUPPORT_CONTACT.email}</Placeholder>
                </dd>
              </dl>
              <p className="font-body text-body-md text-muted">
                Questions about these policies? See the <Link href="/faq" className="text-accent-red underline">FAQ</Link>{' '}
                or write to us.
              </p>
            </section>
          </article>
        </div>
      </section>
    </>
  );
}
