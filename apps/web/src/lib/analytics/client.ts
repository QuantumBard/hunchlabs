/**
 * Web analytics facade (Plan 03 G10, Plan 01 §15.6). Public pages and islands call
 * `trackClientEvent`; events are validated and PII-checked by `@hunchlabs/analytics` before any
 * transport sees them.
 *
 * Transport: PostHog through the first-party `/ingest` rewrite when `NEXT_PUBLIC_POSTHOG_KEY` is
 * set (pseudonymous ids, no person profile until `identify`, GeoIP off); otherwise `console` in
 * development and `noop` elsewhere. Never loaded on `/auth/*` or `/account/*`.
 */
import {
  type AnalyticsContext,
  type AnalyticsEvent,
  type ClientTracker,
  type ExposureLogger,
  type PAGE_TYPES,
  createClientTracker,
  createExposureLogger,
  createTransport,
} from '@hunchlabs/analytics';
import type { Attribution } from '@hunchlabs/contracts';

import { captureAttributionInBrowser } from '@/lib/attribution';

export type PageType = (typeof PAGE_TYPES)[number];

/** First-party PostHog path (Plan 01 §15.4); the rewrite lives in `next.config.ts`. */
export const POSTHOG_INGEST_PATH = '/ingest';

let tracker: ClientTracker | null = null;
let exposureLogger: ExposureLogger | null = null;

function deviceType(): AnalyticsContext['deviceType'] {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
  if (window.matchMedia('(max-width: 767px)').matches) return 'mobile';
  if (window.matchMedia('(max-width: 1023px)').matches) return 'tablet';
  return 'desktop';
}

/** Attribution cookie → event context (last touch first, first touch kept separately). */
export function contextFromAttribution(attribution: Attribution | undefined): AnalyticsContext {
  const last = attribution?.lastTouch ?? attribution?.firstTouch;
  const first = attribution?.firstTouch;
  const context: Record<string, string> = {};
  if (last?.refType) context.refType = last.refType;
  if (last?.channel) context.channel = last.channel;
  if (last?.utmSource) context.utmSource = last.utmSource;
  if (last?.utmMedium) context.utmMedium = last.utmMedium;
  if (last?.utmCampaign) context.utmCampaign = last.utmCampaign;
  if (first?.utmSource) context.firstUtmSource = first.utmSource;
  if (first?.utmMedium) context.firstUtmMedium = first.utmMedium;
  if (first?.utmCampaign) context.firstUtmCampaign = first.utmCampaign;
  return context as AnalyticsContext;
}

function getTracker(): ClientTracker | null {
  if (typeof window === 'undefined') return null;
  if (tracker) return tracker;
  const { anonymousId, attribution } = captureAttributionInBrowser();
  if (!anonymousId) return null;
  const development = process.env.NODE_ENV === 'development';
  const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const transport = createTransport(
    posthogKey
      ? { kind: 'posthog', posthog: { apiKey: posthogKey, host: POSTHOG_INGEST_PATH, keepalive: true } }
      : { kind: development ? 'console' : 'noop' },
  );
  const device = deviceType();
  tracker = createClientTracker({
    transport,
    anonymousId,
    context: { ...contextFromAttribution(attribution), actorRole: 'anonymous', ...(device ? { deviceType: device } : {}) },
    onInvalid: development ? (error) => console.warn(error.message) : 'drop',
  });
  return tracker;
}

/** Fire-and-forget; invalid or PII-bearing events are dropped (and warned about in dev). */
export function trackClientEvent(event: AnalyticsEvent): void {
  void getTracker()?.track(event);
}

/** `experiment.exposed`, once per visitor, flag and day (G28). */
export function logExperimentExposure(flag: string, variant: string): void {
  const current = getTracker();
  if (!current) return;
  exposureLogger ??= createExposureLogger({ tracker: current });
  void exposureLogger({ flag, variant, context: current.currentContext() });
}
