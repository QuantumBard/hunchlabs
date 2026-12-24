import type { MetadataRoute } from 'next';

import { buildRobots, isIndexableEnvironment } from './(marketing)/_lib/seo';
import { siteUrl } from './(marketing)/_lib/site';

/** Read at request time so one build never leaks "index me" into a staging or preview deploy. */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return buildRobots({ indexable: isIndexableEnvironment(), baseUrl: siteUrl() });
}
