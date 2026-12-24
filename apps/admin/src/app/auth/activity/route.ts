import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Idle-watcher heartbeat while a staff member is active on one page. The middleware does the
 * work: it refuses idle or expired sessions (401) and otherwise refreshes the activity cookie.
 */
export function POST() {
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
}
