import type { NextRequest } from 'next/server';
import { seeOther } from '@/lib/session/route-helpers';

/** Legacy OAuth return URL: forwards to `/auth/callback` with the same query. */
export function GET(request: NextRequest) {
  return seeOther(`/auth/callback${request.nextUrl.search}`, 307);
}
