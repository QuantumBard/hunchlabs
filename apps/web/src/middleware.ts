import type { NextRequest } from 'next/server';
import { updateSession } from '@/utils/supabase/middleware';

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

/**
 * Skipped entirely (so they never carry `Set-Cookie` and stay CDN-cacheable): `/`, marketing pages,
 * `/b/*`, `/brands/*`, `/s/*`, `/og/*`, `/sitemap.xml`, `/robots.txt`, `/api/health`, Next.js
 * assets, `/images/*` and any path with a file extension. Pages use `(?:/|$)` boundaries, so
 * `/pricing-x` still runs the middleware. Keep in sync with `isPublicCacheablePath`
 * (`@/utils/supabase/middleware`); `tests/auth-middleware.test.ts` checks both.
 */
export const config = {
  matcher: [
    '/((?!$|_next/static|_next/image|favicon\\.ico|images/|api/health(?:/|$)|og(?:/|$)|sitemap\\.xml$|robots\\.txt$|how-it-works(?:/|$)|pricing(?:/|$)|use-cases(?:/|$)|examples(?:/|$)|faq(?:/|$)|legal(?:/|$)|methodology(?:/|$)|for-buyers(?:/|$)|waitlist(?:/|$)|b(?:/|$)|brands(?:/|$)|s(?:/|$)|.*\\.[A-Za-z0-9]+$).*)',
  ],
};
