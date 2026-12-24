import { describe, expect, it, vi } from 'vitest';

import {
  AnalyticsValidationError,
  ConsoleTransport,
  MemoryTransport,
  NoopTransport,
  PostHogTransport,
  createClientTracker,
  createServerTracker,
  createTransport,
} from '../src/index.js';

const anonymousId = '0b7f3f4e-8d7c-4c1e-9a55-1f2e3d4c5b6a';
const userId = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const fixed = () => new Date('2026-12-24T10:00:00.000Z');
let counter = 0;
const ids = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

describe('ClientTracker', () => {
  it('attaches the visitor context and drops invalid events by default', async () => {
    const transport = new MemoryTransport();
    const onInvalid = vi.fn();
    const tracker = createClientTracker({ transport, anonymousId, context: { channel: 'whatsapp' }, now: fixed, generateId: ids, onInvalid });

    await tracker.track({ name: 'page.viewed', properties: { pageType: 'home' } });
    await tracker.track({ name: 'page.viewed', properties: { pageType: 'guide', pageId: 'call me 98765 43210' } });

    expect(transport.envelopes).toHaveLength(1);
    expect(transport.envelopes[0]).toMatchObject({
      event: 'page.viewed',
      distinctId: anonymousId,
      timestamp: '2026-12-24T10:00:00.000Z',
      properties: { pageType: 'home' },
      context: { anonymousId, channel: 'whatsapp' },
    });
    expect(onInvalid).toHaveBeenCalledWith(expect.any(AnalyticsValidationError));
  });

  it('identify links the anonymous id; reset forgets the user', async () => {
    const transport = new MemoryTransport();
    const tracker = createClientTracker({ transport, anonymousId, now: fixed, generateId: ids });

    await tracker.identify(userId, 'seller');
    await tracker.track({ name: 'waitlist.form_started', properties: { role: 'seller' } });
    tracker.reset();
    await tracker.track({ name: 'page.viewed', properties: { pageType: 'home' } });

    expect(transport.events()).toEqual(['$identify', 'waitlist.form_started', 'page.viewed']);
    expect(transport.envelopes[0]).toMatchObject({ distinctId: userId, context: { anonymousId, userId, actorRole: 'seller' } });
    expect(transport.envelopes[1]?.distinctId).toBe(userId);
    expect(transport.envelopes[2]).toMatchObject({ distinctId: anonymousId, context: { actorRole: 'anonymous' } });
    expect(transport.envelopes[2]?.context.userId).toBeUndefined();
  });

  it('never lets a transport failure reach the caller', async () => {
    const onTransportError = vi.fn();
    const tracker = createClientTracker({
      transport: { name: 'broken', send: async () => Promise.reject(new Error('offline')) },
      anonymousId,
      onTransportError,
    });
    await expect(tracker.track({ name: 'page.viewed', properties: { pageType: 'home' } })).resolves.toBeUndefined();
    expect(onTransportError).toHaveBeenCalledOnce();
  });
});

describe('ServerTracker', () => {
  it('throws on invalid events and requires a subject per call', async () => {
    const transport = new MemoryTransport();
    const tracker = createServerTracker({ transport, now: fixed, generateId: ids });

    await expect(tracker.track({ name: 'page.viewed', properties: { pageType: 'home' } })).rejects.toThrow(/userId or anonymousId/);
    await expect(
      tracker.track({ name: 'referral.attributed', properties: { programme: 'seller_to_seller', refereeRole: 'seller', email: 'x@y.in' } as never }, { userId }),
    ).rejects.toThrow(AnalyticsValidationError);

    await tracker.track({ name: 'referral.attributed', properties: { programme: 'seller_to_seller', refereeRole: 'seller' } }, { userId });
    expect(transport.envelopes).toHaveLength(1);
    expect(transport.envelopes[0]?.context).toEqual({ deviceType: 'server', userId });
  });
});

describe('transports', () => {
  it('builds a PostHog batch with pseudonymous ids and no person profile while anonymous', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200 }));
    const transport = new PostHogTransport({ apiKey: 'phc_test', host: '/ingest/', fetch });
    const tracker = createClientTracker({ transport, anonymousId, now: fixed, generateId: ids });

    await tracker.track({ name: 'page.viewed', properties: { pageType: 'pricing' } });
    await tracker.identify(userId);

    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, { body: string; method: string }];
    expect(url).toBe('/ingest/batch/');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body) as { api_key: string; batch: Array<Record<string, unknown>> };
    expect(body.api_key).toBe('phc_test');
    expect(body.batch[0]).toMatchObject({
      event: 'page.viewed',
      distinct_id: anonymousId,
      properties: { pageType: 'pricing', $process_person_profile: false, $geoip_disable: true },
    });
    const identify = JSON.parse((fetch.mock.calls[1] as unknown as [string, { body: string }])[1].body) as {
      batch: Array<{ event: string; distinct_id: string; properties: Record<string, unknown> }>;
    };
    expect(identify.batch[0]).toMatchObject({ event: '$identify', distinct_id: userId, properties: { $anon_distinct_id: anonymousId, $process_person_profile: true } });
  });

  it('reports PostHog HTTP failures', async () => {
    const transport = new PostHogTransport({ apiKey: 'k', host: 'https://eu.i.posthog.example', fetch: async () => ({ ok: false, status: 503 }) });
    await expect(
      transport.send([{ messageId: 'm', event: 'page.viewed', distinctId: anonymousId, timestamp: 't', properties: {}, context: {} }]),
    ).rejects.toThrow(/503/);
  });

  it('defaults to noop and only uses PostHog when fully configured', () => {
    expect(createTransport()).toBeInstanceOf(NoopTransport);
    expect(createTransport({ kind: 'console' })).toBeInstanceOf(ConsoleTransport);
    expect(createTransport({ kind: 'posthog' })).toBeInstanceOf(NoopTransport);
    expect(createTransport({ kind: 'posthog', posthog: { apiKey: 'k', host: '/ingest', fetch: async () => ({ ok: true, status: 200 }) } })).toBeInstanceOf(
      PostHogTransport,
    );
  });

  it('console transport logs name and properties', async () => {
    const log = vi.fn();
    await new ConsoleTransport(log).send([{ messageId: 'm', event: 'page.viewed', distinctId: 'd', timestamp: 't', properties: { pageType: 'home' }, context: {} }]);
    expect(log).toHaveBeenCalledWith('[analytics]', 'page.viewed', { pageType: 'home' }, {});
  });
});
