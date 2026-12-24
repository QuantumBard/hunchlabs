import { attributionTouchSchema, type Attribution, type AttributionTouch } from '@hunchlabs/contracts';

/**
 * Attribution snapshot for `POST /checkout/preorders` (Plan 02 §14.3-5, Plan 03 G2): the last
 * touch from growth's first-party `hl_attr` cookie (first touch as a fallback), validated against
 * the strict contract. Never invented: no cookie, no attribution.
 */
export function checkoutAttributionTouch(attribution: Attribution | undefined): AttributionTouch | undefined {
  const touch = attribution?.lastTouch ?? attribution?.firstTouch;
  if (!touch) return undefined;
  const parsed = attributionTouchSchema.safeParse(touch);
  return parsed.success ? parsed.data : undefined;
}
