/**
 * SLA timers (Plan 02 §8.3: grievance ack 48 h, resolve 30 days, breach alerts at 80 %; review
 * queues and chargeback respond-by dates use the same states). Pure, driven by an explicit `now`.
 */

export type SlaState = 'met' | 'met-late' | 'on-track' | 'at-risk' | 'breached' | 'none';

export interface SlaInput {
  startAt: string | Date;
  dueAt: string | Date | null;
  doneAt?: string | Date | null;
  now: Date;
}

export interface SlaStatus {
  state: SlaState;
  /** Positive while time remains, negative once overdue (ms). */
  remainingMs: number | null;
  /** Share of the window used (0–1+). */
  used: number | null;
}

export const SLA_AT_RISK = 0.8;

const toMs = (value: string | Date) => (value instanceof Date ? value.getTime() : Date.parse(value));

export function slaStatus(input: SlaInput): SlaStatus {
  if (!input.dueAt) return { state: 'none', remainingMs: null, used: null };
  const start = toMs(input.startAt);
  const due = toMs(input.dueAt);
  const window = Math.max(due - start, 1);
  if (input.doneAt) {
    const done = toMs(input.doneAt);
    return { state: done <= due ? 'met' : 'met-late', remainingMs: due - done, used: (done - start) / window };
  }
  const now = input.now.getTime();
  const used = (now - start) / window;
  const remainingMs = due - now;
  if (remainingMs < 0) return { state: 'breached', remainingMs, used };
  return { state: used >= SLA_AT_RISK ? 'at-risk' : 'on-track', remainingMs, used };
}

export function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  const minutes = Math.round(abs / 60_000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h${minutes % 60 >= 30 && hours < 10 ? ' 30 min' : ''}`;
  return `${Math.floor(hours / 24)} days`;
}

export function slaLabel(status: SlaStatus, noun = 'Due'): string {
  switch (status.state) {
    case 'none':
      return 'No SLA';
    case 'met':
      return `${noun}: met`;
    case 'met-late':
      return `${noun}: met late`;
    case 'breached':
      return `${noun}: overdue by ${formatDuration(status.remainingMs ?? 0)}`;
    default:
      return `${noun} in ${formatDuration(status.remainingMs ?? 0)}`;
  }
}
