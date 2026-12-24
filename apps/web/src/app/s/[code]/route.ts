import { shortLinkResponse } from '../_lib/short-link';

/** `GET /s/{code}` → 302 to the batch page with channel and referral tags (no cookies). */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return shortLinkResponse(code);
}
