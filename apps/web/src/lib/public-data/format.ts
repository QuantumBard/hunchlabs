/**
 * Deterministic India Standard Time formatting (UTC+05:30, no DST). Computed by hand rather than
 * with `Intl` so server and browser renders always produce the same string (no hydration drift,
 * no dependence on the runtime's ICU data). Shared by public pages, checkout, buyer and seller UIs.
 */

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface IstParts {
  year: number;
  /** 0–11 */
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

function toMs(value: string | number | Date): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  return Date.parse(value);
}

export function istParts(value: string | number | Date): IstParts | null {
  const ms = toMs(value);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms + IST_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

/** "12 Jan 2027" (or "Tue, 12 Jan 2027" with `weekday`). */
export function formatIstDate(value: string | number | Date, options: { weekday?: boolean } = {}): string {
  const p = istParts(value);
  if (!p) return '—';
  const date = `${p.day} ${MONTHS_SHORT[p.month]} ${p.year}`;
  return options.weekday ? `${WEEKDAYS_SHORT[p.weekday]}, ${date}` : date;
}

/** "12 Jan" when in `referenceYear`, else "12 Jan 2027". */
export function formatIstShortDate(value: string | number | Date, referenceYear?: number): string {
  const p = istParts(value);
  if (!p) return '—';
  return referenceYear === p.year ? `${p.day} ${MONTHS_SHORT[p.month]}` : `${p.day} ${MONTHS_SHORT[p.month]} ${p.year}`;
}

/** "11:59 pm". */
export function formatIstTime(value: string | number | Date): string {
  const p = istParts(value);
  if (!p) return '—';
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${hour12}:${String(p.minute).padStart(2, '0')} ${p.hour < 12 ? 'am' : 'pm'}`;
}

/** "12 Jan 2027, 11:59 pm IST". */
export function formatIstDateTime(value: string | number | Date): string {
  const p = istParts(value);
  if (!p) return '—';
  return `${formatIstDate(value)}, ${formatIstTime(value)} IST`;
}

/** Cutoffs are always 23:59:59 IST: "11:59 pm IST on 12 Jan 2027". */
export function formatCutoff(value: string | number | Date): string {
  const p = istParts(value);
  if (!p) return '—';
  return `${formatIstTime(value)} IST on ${formatIstDate(value)}`;
}

/** Date-only range: "3–10 Mar 2027", "28 Feb – 6 Mar 2027", "28 Dec 2026 – 4 Jan 2027". */
export function formatIstDateRange(from: string | number | Date, to: string | number | Date): string {
  const a = istParts(from);
  const b = istParts(to);
  if (!a || !b) return '—';
  if (a.year === b.year && a.month === b.month) {
    return a.day === b.day ? formatIstDate(from) : `${a.day}–${b.day} ${MONTHS_SHORT[b.month]} ${b.year}`;
  }
  if (a.year === b.year) return `${a.day} ${MONTHS_SHORT[a.month]} – ${b.day} ${MONTHS_SHORT[b.month]} ${b.year}`;
  return `${formatIstDate(from)} – ${formatIstDate(to)}`;
}

/** `YYYY-MM-DD` of the IST calendar day (for `<input type="date">`). */
export function istDateInputValue(value: string | number | Date): string {
  const p = istParts(value);
  if (!p) return '';
  return `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** `YYYY-MM-DD` (an IST calendar day) → ISO instant of 23:59:59 IST that day (batch cutoffs). */
export function istEndOfDayIso(dateInput: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
  if (!match) return null;
  const [, y, m, d] = match;
  const utcMs = Date.UTC(Number(y), Number(m) - 1, Number(d), 23, 59, 59) - IST_OFFSET_MS;
  const check = istParts(utcMs);
  if (!check || check.day !== Number(d) || check.month !== Number(m) - 1) return null;
  return new Date(utcMs).toISOString();
}

/** `YYYY-MM-DD` (an IST calendar day) → ISO instant of 00:00:00 IST that day. */
export function istStartOfDayIso(dateInput: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
  if (!match) return null;
  const [, y, m, d] = match;
  const utcMs = Date.UTC(Number(y), Number(m) - 1, Number(d), 0, 0, 0) - IST_OFFSET_MS;
  const check = istParts(utcMs);
  if (!check || check.day !== Number(d) || check.month !== Number(m) - 1) return null;
  return new Date(utcMs).toISOString();
}

export interface CountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  ended: boolean;
}

/** Time left until a real deadline (never synthetic: callers pass the batch's `closeAt ?? cutoffAt`). */
export function countdownParts(deadline: string | number | Date, now: number = Date.now()): CountdownParts {
  const target = toMs(deadline);
  const totalMs = Number.isFinite(target) ? Math.max(0, target - now) : 0;
  const totalSeconds = Math.floor(totalMs / 1000);
  return {
    totalMs,
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
    ended: totalMs === 0,
  };
}

/** "3 days 4 hours left", "5 hours 12 min left", "Closed". */
export function formatCountdown(parts: CountdownParts): string {
  if (parts.ended) return 'Closed';
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (parts.days > 0) return `${plural(parts.days, 'day')} ${plural(parts.hours, 'hour')} left`;
  if (parts.hours > 0) return `${plural(parts.hours, 'hour')} ${parts.minutes} min left`;
  if (parts.minutes > 0) return `${parts.minutes} min left`;
  return 'Less than a minute left';
}
