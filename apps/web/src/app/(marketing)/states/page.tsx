import type { Metadata } from 'next';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { pageMetadata } from '../_lib/site';
import { StateLibrary } from './_components/state-library';

/** Internal page: kept for the team, never indexed or linked from the public footer (Plan 03 §13 #13). */
export const metadata: Metadata = pageMetadata({
  title: 'State library',
  description: 'Internal library of empty, loading, error and permission states.',
  path: '/states',
  noindex: true,
});

export default function SystemStatesPage() {
  return (
    <>
      <TrackPageView pageType="guide" pageId="states" />
      <StateLibrary />
    </>
  );
}
