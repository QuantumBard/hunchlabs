import { describe, expect, it } from 'vitest';

import { evaluateActivity, FRESH_SESSION_GRACE_SEC, heartbeatDue, HEARTBEAT_INTERVAL_MS, idleExpired, isPrefetchRequest, parseEpochSeconds } from '@/lib/auth/session-policy';
import { formatDuration, slaLabel, slaStatus } from '@/lib/sla';

const HOUR = 3_600_000;
const start = '2026-12-24T00:00:00.000Z';
const ackDue = '2026-12-26T00:00:00.000Z'; // 48 h
const at = (hours: number) => new Date(Date.parse(start) + hours * HOUR);

describe('SLA timers (grievance ack 48 h, alerts at 80 %)', () => {
  it('is on track early, at risk from 80 % of the window, breached after the due time', () => {
    expect(slaStatus({ startAt: start, dueAt: ackDue, now: at(10) }).state).toBe('on-track');
    expect(slaStatus({ startAt: start, dueAt: ackDue, now: at(38.3) }).state).toBe('on-track');
    expect(slaStatus({ startAt: start, dueAt: ackDue, now: at(38.4) }).state).toBe('at-risk');
    expect(slaStatus({ startAt: start, dueAt: ackDue, now: at(49) })).toMatchObject({ state: 'breached', remainingMs: -HOUR });
  });

  it('records whether it was met in time once done', () => {
    expect(slaStatus({ startAt: start, dueAt: ackDue, doneAt: at(47).toISOString(), now: at(60) }).state).toBe('met');
    expect(slaStatus({ startAt: start, dueAt: ackDue, doneAt: at(50).toISOString(), now: at(60) }).state).toBe('met-late');
    expect(slaStatus({ startAt: start, dueAt: null, now: at(1) }).state).toBe('none');
  });

  it('labels timers for staff', () => {
    expect(slaLabel(slaStatus({ startAt: start, dueAt: ackDue, now: at(49) }), 'Acknowledgement')).toBe('Acknowledgement: overdue by 1 h');
    expect(slaLabel(slaStatus({ startAt: start, dueAt: ackDue, now: at(0) }))).toBe('Due in 2 days');
    expect(slaLabel(slaStatus({ startAt: start, dueAt: null, now: at(0) }))).toBe('No SLA');
    expect(formatDuration(20_000)).toBe('1 min');
    expect(formatDuration(-90 * 60_000)).toBe('1 h 30 min');
  });
});

describe('staff session limits (12 h absolute, 60 min idle)', () => {
  const base = { nowSec: 100_000, idleSec: 3_600, maxAgeSec: 43_200 };

  it('ends sessions past the absolute limit or without a start time', () => {
    expect(evaluateActivity({ ...base, sessionStartSec: base.nowSec - 43_201, lastSeenSec: base.nowSec })).toBe('max-age');
    expect(evaluateActivity({ ...base, sessionStartSec: null, lastSeenSec: base.nowSec })).toBe('max-age');
  });

  it('ends sessions idle for more than 60 minutes', () => {
    expect(evaluateActivity({ ...base, sessionStartSec: base.nowSec - 7_200, lastSeenSec: base.nowSec - 3_601 })).toBe('idle');
    expect(evaluateActivity({ ...base, sessionStartSec: base.nowSec - 7_200, lastSeenSec: base.nowSec - 3_000 })).toBe('active');
  });

  it('gives a brand-new session a short grace before the activity cookie exists, then treats it as idle', () => {
    expect(evaluateActivity({ ...base, sessionStartSec: base.nowSec - FRESH_SESSION_GRACE_SEC, lastSeenSec: null })).toBe('active');
    expect(evaluateActivity({ ...base, sessionStartSec: base.nowSec - FRESH_SESSION_GRACE_SEC - 1, lastSeenSec: null })).toBe('idle');
  });

  it('does not trust an activity cookie from the future', () => {
    expect(evaluateActivity({ ...base, sessionStartSec: base.nowSec - 60, lastSeenSec: base.nowSec + 61 })).toBe('idle');
  });

  it('parses only plausible epoch seconds', () => {
    expect(parseEpochSeconds('1798000000')).toBe(1_798_000_000);
    for (const bad of ['', '12', '1798000000.5', '-1798000000', 'abc', null, undefined]) expect(parseEpochSeconds(bad)).toBeNull();
  });

  it('does not count prefetches as activity', () => {
    expect(isPrefetchRequest(new Headers({ 'next-router-prefetch': '1' }))).toBe(true);
    expect(isPrefetchRequest(new Headers({ purpose: 'prefetch' }))).toBe(true);
    expect(isPrefetchRequest(new Headers({ 'sec-purpose': 'prefetch;prerender' }))).toBe(true);
    expect(isPrefetchRequest(new Headers({ accept: 'text/html' }))).toBe(false);
  });

  it('idle watcher signs out at the limit and pings at most every 5 minutes while active', () => {
    expect(idleExpired(0, 3_600_000, 3_600)).toBe(true);
    expect(idleExpired(0, 3_599_999, 3_600)).toBe(false);
    expect(heartbeatDue(0, 10, HEARTBEAT_INTERVAL_MS)).toBe(true);
    expect(heartbeatDue(0, 10, HEARTBEAT_INTERVAL_MS - 1)).toBe(false);
    expect(heartbeatDue(100, 50, HEARTBEAT_INTERVAL_MS + 100)).toBe(false);
  });
});
