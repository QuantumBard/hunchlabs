/**
 * Delivery adapters behind one interface (Plan 01 §15.6, D-10). The default is `noop` (or
 * `console` in development); PostHog is opt-in by configuration and is never exercised over
 * the network in tests (inject `fetch`).
 */
import type { AnalyticsContext } from './context.js';

export interface AnalyticsEnvelope {
  /** Idempotency key (UUID). */
  messageId: string;
  /** Event name, or `$identify` when an anonymous id is linked to a user id. */
  event: string;
  /** `userId` when known, else `anonymousId`. */
  distinctId: string;
  /** ISO-8601. */
  timestamp: string;
  properties: Record<string, unknown>;
  context: AnalyticsContext;
}

export interface AnalyticsTransport {
  readonly name: string;
  send(envelopes: readonly AnalyticsEnvelope[]): Promise<void>;
}

export class NoopTransport implements AnalyticsTransport {
  readonly name = 'noop';
  async send(): Promise<void> {}
}

type LogFn = (...args: unknown[]) => void;
const defaultLog: LogFn = (...args) => (globalThis as { console?: { info: LogFn } }).console?.info(...args);

export class ConsoleTransport implements AnalyticsTransport {
  readonly name = 'console';
  constructor(private readonly log: LogFn = defaultLog) {}

  async send(envelopes: readonly AnalyticsEnvelope[]): Promise<void> {
    for (const envelope of envelopes) this.log('[analytics]', envelope.event, envelope.properties, envelope.context);
  }
}

/** Keeps envelopes in memory (tests, local debugging). */
export class MemoryTransport implements AnalyticsTransport {
  readonly name = 'memory';
  readonly envelopes: AnalyticsEnvelope[] = [];

  async send(envelopes: readonly AnalyticsEnvelope[]): Promise<void> {
    this.envelopes.push(...envelopes);
  }

  events(): string[] {
    return this.envelopes.map((envelope) => envelope.event);
  }

  clear(): void {
    this.envelopes.length = 0;
  }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; keepalive?: boolean }) => Promise<{ ok: boolean; status: number }>;

export interface PostHogTransportOptions {
  /** Project API key (public `phc_…`; safe in the browser). */
  apiKey: string;
  /**
   * Ingestion origin. Browser: the first-party rewrite (e.g. `/ingest`) so no third-party
   * script or cookie is involved. Server: the PostHog region host.
   */
  host: string;
  fetch?: FetchLike;
  /** `true` in browsers: lets the request finish during page unload. */
  keepalive?: boolean;
}

/**
 * PostHog capture API (`POST {host}/batch/`), pseudonymous ids only. Matches Plan 01 §15.6:
 * person profiles only for identified users (`$process_person_profile` false while anonymous),
 * GeoIP lookup disabled; IP discard is also set in the project settings.
 */
export class PostHogTransport implements AnalyticsTransport {
  readonly name = 'posthog';
  private readonly fetchImpl: FetchLike;

  constructor(private readonly options: PostHogTransportOptions) {
    const globalFetch = (globalThis as { fetch?: FetchLike }).fetch;
    const fetchImpl = options.fetch ?? globalFetch;
    if (!fetchImpl) throw new Error('PostHogTransport needs fetch');
    this.fetchImpl = fetchImpl;
  }

  /** Request body for a batch (exposed for tests). */
  buildBody(envelopes: readonly AnalyticsEnvelope[]): { api_key: string; batch: unknown[] } {
    return {
      api_key: this.options.apiKey,
      batch: envelopes.map((envelope) => {
        const identified = Boolean(envelope.context.userId);
        const properties: Record<string, unknown> = {
          ...envelope.properties,
          ...envelope.context,
          distinct_id: envelope.distinctId,
          $lib: 'hunchlabs-analytics',
          $geoip_disable: true,
          $process_person_profile: identified,
        };
        if (envelope.event === '$identify' && envelope.context.anonymousId) {
          properties.$anon_distinct_id = envelope.context.anonymousId;
        }
        return {
          uuid: envelope.messageId,
          event: envelope.event,
          distinct_id: envelope.distinctId,
          timestamp: envelope.timestamp,
          properties,
        };
      }),
    };
  }

  async send(envelopes: readonly AnalyticsEnvelope[]): Promise<void> {
    if (envelopes.length === 0) return;
    const url = `${this.options.host.replace(/\/+$/, '')}/batch/`;
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.buildBody(envelopes)),
      ...(this.options.keepalive ? { keepalive: true } : {}),
    });
    if (!response.ok) throw new Error(`PostHog capture failed with HTTP ${response.status}`);
  }
}

export type TransportKind = 'noop' | 'console' | 'posthog';

export interface TransportConfig {
  kind?: TransportKind;
  posthog?: PostHogTransportOptions;
}

/** Picks an adapter; PostHog only when explicitly configured with a key and host. */
export function createTransport(config: TransportConfig = {}): AnalyticsTransport {
  if (config.kind === 'posthog' && config.posthog?.apiKey && config.posthog.host) {
    return new PostHogTransport(config.posthog);
  }
  if (config.kind === 'console') return new ConsoleTransport();
  return new NoopTransport();
}
