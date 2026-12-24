import { PLATFORM_PERMISSIONS } from '@hunchlabs/auth';
import { type NextRequest, NextResponse } from 'next/server';

import { createAdminClient } from '@/lib/api/admin-client';
import { classifyApiError } from '@/lib/api/errors';
import { requireStaff } from '@/lib/auth/session';
import { sameOriginNavigation } from '@/lib/decisions/case-subject';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(status: number, message: string): NextResponse {
  return new NextResponse(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

/**
 * Opens a private file (KYB documents, evidence). The signed URL (≤ 5 minutes, minted and audited
 * by the API) is created only when a reviewer clicks, never embedded in pages. With `?payout=<id>`,
 * Finance opens a file attached to that payout (supplier PO, spend proof) and nothing else.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params;
  if (!UUID.test(assetId)) return text(404, 'File not found.');
  const payoutId = request.nextUrl.searchParams.get('payout');
  if (payoutId !== null && !UUID.test(payoutId)) return text(404, 'File not found.');
  if (!sameOriginNavigation(request.headers)) return text(403, 'Open files from the admin console.');
  const { accessToken, allowed } = await requireStaff({ anyOf: [payoutId ? PLATFORM_PERMISSIONS.FINANCE_READ : PLATFORM_PERMISSIONS.MODERATION_DECIDE] });
  if (!allowed) return text(403, payoutId ? 'Your platform role cannot open payout files.' : 'Your platform role cannot open seller files.');
  try {
    const client = createAdminClient(accessToken);
    const { url } = payoutId ? await client.money.payoutFileUrl(payoutId, assetId) : await client.moderation.assetUrl(assetId);
    if (!/^https?:$/.test(new URL(url).protocol)) return text(502, 'The API returned an unusable file link.');
    return NextResponse.redirect(url, { status: 303, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  } catch (caught) {
    const error = classifyApiError(caught, payoutId ? 'GET /v1/admin/payouts/:payoutId/files/:assetId/url' : 'GET /v1/admin/assets/:assetId/url');
    if (error.kind === 'missing-endpoint') return text(501, `Endpoint not available yet: ${error.route}.`);
    if (error.kind === 'session') return NextResponse.redirect(new URL('/auth/sign-out?reason=expired', request.url), 303);
    return text(error.status >= 400 ? error.status : 502, error.message);
  }
}
