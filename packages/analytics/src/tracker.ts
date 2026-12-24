/**
 * Trackers (Plan 01 §15.6). Every event is validated against its spec and scanned for PII before
 * it reaches a transport. The client tracker holds one visitor's context; the server tracker
 * takes the subject per call (API/worker track many users).
 */
import { type AnalyticsContext, mergeContext, validateContext } from './context.js';
import type { AnalyticsEvent } from './events.js';
import type { AnalyticsEnvelope, AnalyticsTransport } from './transports.js';
import { AnalyticsValidationError, validateEvent } from './validate.js';

/** Minimal interface other packages depend on (unchanged from the original taxonomy). */
export interface AnalyticsTracker {
  track(event: AnalyticsEvent, context?: AnalyticsContext): Promise<void>;
}

/** What to do with an invalid event: throw (tests, server), drop silently, or report. */
export type InvalidEventPolicy = 'throw' | 'drop' | ((error: AnalyticsValidationError) => void);

interface BaseOptions {
  transport: AnalyticsTransport;
  onInvalid?: InvalidEventPolicy;
  /** Transport failures never break the caller; they are reported here. */
  onTransportError?: (error: unknown) => void;
  now?: () => Date;
  generateId?: () => string;
}

function defaultId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

abstract class BaseTracker {
  protected readonly transport: AnalyticsTransport;
  private readonly onInvalid: InvalidEventPolicy;
  private readonly onTransportError: (error: unknown) => void;
  private readonly now: () => Date;
  private readonly generateId: () => string;

  constructor(options: BaseOptions) {
    this.transport = options.transport;
    this.onInvalid = options.onInvalid ?? 'throw';
    this.onTransportError = options.onTransportError ?? (() => undefined);
    this.now = options.now ?? (() => new Date());
    this.generateId = options.generateId ?? defaultId;
  }

  protected reject(error: AnalyticsValidationError): void {
    if (this.onInvalid === 'throw') throw error;
    if (typeof this.onInvalid === 'function') this.onInvalid(error);
  }

  /** Validates and builds an envelope; `null` when the event was rejected without throwing. */
  protected envelope(event: { name: string; properties: Record<string, unknown> }, context: AnalyticsContext): AnalyticsEnvelope | null {
    const violations = [...validateEvent(event), ...validateContext(context)];
    if (violations.length > 0) {
      this.reject(new AnalyticsValidationError(event.name, violations));
      return null;
    }
    const distinctId = context.userId ?? context.anonymousId;
    if (!distinctId) {
      this.reject(new AnalyticsValidationError(event.name, [{ path: 'context', reason: 'userId or anonymousId is required' }]));
      return null;
    }
    const properties = Object.fromEntries(Object.entries(event.properties).filter(([, value]) => value !== undefined));
    return {
      messageId: this.generateId(),
      event: event.name,
      distinctId,
      timestamp: this.now().toISOString(),
      properties,
      context,
    };
  }

  protected async deliver(envelope: AnalyticsEnvelope | null): Promise<void> {
    if (!envelope) return;
    try {
      await this.transport.send([envelope]);
    } catch (error) {
      this.onTransportError(error);
    }
  }

  protected identifyEnvelope(context: AnalyticsContext): AnalyticsEnvelope | null {
    if (!context.userId) return null;
    const violations = validateContext(context);
    if (violations.length > 0) {
      this.reject(new AnalyticsValidationError('$identify', violations));
      return null;
    }
    return {
      messageId: this.generateId(),
      event: '$identify',
      distinctId: context.userId,
      timestamp: this.now().toISOString(),
      properties: {},
      context,
    };
  }
}

export interface ClientTrackerOptions extends BaseOptions {
  /** `hl_aid`. */
  anonymousId: string;
  context?: AnalyticsContext;
}

/** One visitor (browser). Call `identify(userId)` after bootstrap and `reset()` on sign-out. */
export class ClientTracker extends BaseTracker implements AnalyticsTracker {
  private context: AnalyticsContext;

  constructor(options: ClientTrackerOptions) {
    super(options);
    this.context = mergeContext(options.context, { anonymousId: options.anonymousId });
  }

  currentContext(): AnalyticsContext {
    return { ...this.context };
  }

  setContext(partial: AnalyticsContext): void {
    this.context = mergeContext(this.context, partial);
  }

  async track(event: AnalyticsEvent, context?: AnalyticsContext): Promise<void> {
    await this.deliver(this.envelope(event, mergeContext(this.context, context)));
  }

  /** Links the anonymous history to the internal user id (pseudonymous; no traits). */
  async identify(userId: string, actorRole?: AnalyticsContext['actorRole']): Promise<void> {
    this.context = mergeContext(this.context, { userId, ...(actorRole ? { actorRole } : {}) });
    await this.deliver(this.identifyEnvelope(this.context));
  }

  /** Sign-out: forget the user id; a fresh anonymous id can be supplied. */
  reset(anonymousId?: string): void {
    const { userId: _userId, actorRole: _role, ...rest } = this.context;
    this.context = mergeContext(rest, anonymousId ? { anonymousId } : undefined, { actorRole: 'anonymous' });
  }
}

export type ServerTrackerOptions = BaseOptions & { context?: AnalyticsContext };

/** API and worker. The subject (userId or anonymousId) comes with every call. */
export class ServerTracker extends BaseTracker implements AnalyticsTracker {
  private readonly defaults: AnalyticsContext;

  constructor(options: ServerTrackerOptions) {
    super(options);
    this.defaults = mergeContext({ deviceType: 'server' }, options.context);
  }

  async track(event: AnalyticsEvent, context?: AnalyticsContext): Promise<void> {
    await this.deliver(this.envelope(event, mergeContext(this.defaults, context)));
  }

  async identify(userId: string, anonymousId?: string): Promise<void> {
    await this.deliver(this.identifyEnvelope(mergeContext(this.defaults, { userId, ...(anonymousId ? { anonymousId } : {}) })));
  }
}

export function createClientTracker(options: ClientTrackerOptions): ClientTracker {
  return new ClientTracker({ onInvalid: 'drop', ...options });
}

export function createServerTracker(options: ServerTrackerOptions): ServerTracker {
  return new ServerTracker(options);
}
