import { Suspense } from 'react';
import Link from 'next/link';
import { DEFAULT_LEGAL_DOCUMENT_VERSIONS } from '@hunchlabs/config';

import { COPY, PRICING, formatInr, pageMetadata } from '@/app/(marketing)/_lib/site';
import { TrackPageView } from '@/lib/analytics/track-page-view';

import { WaitlistForm } from './_components/waitlist-form';

export const metadata = pageMetadata({
  title: 'Join the Founding Makers waitlist',
  description:
    'Tell us about your first batch. We invite Indian makers in small weekly cohorts, starting with shelf-stable packaged food and a few apparel makers. Buyers can sign up for first-batch alerts.',
  path: '/waitlist',
});

const HOW_INVITES_WORK = [
  'We open HunchLabs to makers in small weekly cohorts, starting with shelf-stable packaged food and up to two apparel makers.',
  'Your place on the list is real. We show your actual position among makers waiting, with the time it was checked.',
  'Invites go in order of readiness and category fit. When another maker joins with your link, you move up: an earlier onboarding slot, never a fee credit or cash.',
] as const;

export default function WaitlistPage() {
  return (
    <>
      <TrackPageView pageType="waitlist" />
      <section className="px-gutter-md md:px-gutter-xl py-section-md">
        <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-5 flex flex-col gap-gutter-md">
            <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Waitlist</span>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">{COPY.prelaunchCta}</h1>
            <p className="font-body text-body-lg text-muted">
              {COPY.heroH1} Tell us about your first batch and we&apos;ll invite you when there&apos;s a slot in the next cohort.
            </p>
            <ul className="flex flex-col gap-gutter-sm">
              {HOW_INVITES_WORK.map((line) => (
                <li key={line} className="font-body text-body-md text-muted flex gap-gutter-sm">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-signal-red" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <p className="font-body text-body-md text-muted">
              Founding Makers: the first {PRICING.foundingMakerCount} makers pay 0% on their first batch, and the next {PRICING.founding50Count} pay 0% on
              their first {formatInr(PRICING.founding50WaiverRupees)} of dispatched orders.{' '}
              <Link href="/pricing" className="text-accent-red underline underline-offset-2 hover:text-cloud">
                See pricing
              </Link>
            </p>
            <p className="font-label text-label-sm text-muted">
              Buying, not making? Choose &quot;first-batch alerts&quot; to hear when batches open. {COPY.refundGeneric}
            </p>
          </div>
          <div className="lg:col-span-7">
            <Suspense fallback={<div className="min-h-[640px] rounded-md border border-slate bg-carbon/40" aria-busy="true" />}>
              <WaitlistForm noticeVersion={DEFAULT_LEGAL_DOCUMENT_VERSIONS.privacyNotice} />
            </Suspense>
          </div>
        </div>
      </section>
    </>
  );
}
