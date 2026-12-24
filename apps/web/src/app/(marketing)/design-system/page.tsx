import type { Metadata } from 'next';

import { TrackPageView } from '@/lib/analytics/track-page-view';

import { pageMetadata } from '../_lib/site';
import { DesignSystemShowcase } from './_components/design-system-showcase';

/** Internal page: kept for the team, never indexed or linked from the public footer (Plan 03 §13 #13). */
export const metadata: Metadata = pageMetadata({
  title: 'Design system',
  description: 'Internal component showcase.',
  path: '/design-system',
  noindex: true,
});

export default function DesignSystemPage() {
  return (
    <>
      <TrackPageView pageType="guide" pageId="design-system" />
      <DesignSystemShowcase />
    </>
  );
}
