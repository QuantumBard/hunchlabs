import type { PageInfo } from '@hunchlabs/contracts';

import { badRequest } from './http';

/** DB bigint paise → JSON number (contracts carry money as safe integers). */
export function minorToNumber(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new Error(`Amount ${value} exceeds the safe integer range`);
  return result;
}

export function minorOrNull(value: bigint | null | undefined): number | null {
  return value === null || value === undefined ? null : minorToNumber(value);
}

export const iso = (date: Date): string => date.toISOString();
export const isoOrNull = (date: Date | null | undefined): string | null => (date ? date.toISOString() : null);

export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
const IST_OFFSET_MS = 330 * 60_000;

export const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY_MS);
export const addHours = (date: Date, hours: number): Date => new Date(date.getTime() + hours * HOUR_MS);

/** 00:00:00.000 IST of the IST calendar day after `now`. */
export function startOfNextIstDay(now: Date): Date {
  const istMs = now.getTime() + IST_OFFSET_MS;
  const istMidnight = Math.floor(istMs / DAY_MS) * DAY_MS;
  return new Date(istMidnight + DAY_MS - IST_OFFSET_MS);
}

/** 23:59:59.000 IST of the IST calendar day containing `at`. */
export function endOfIstDay(at: Date): Date {
  const istMs = at.getTime() + IST_OFFSET_MS;
  const istMidnight = Math.floor(istMs / DAY_MS) * DAY_MS;
  return new Date(istMidnight + DAY_MS - 1000 - IST_OFFSET_MS);
}

/** Adds business days (Mon–Fri, IST calendar), keeping the time of day. Used for review SLAs. */
export function addBusinessDays(from: Date, days: number): Date {
  let result = new Date(from.getTime());
  let remaining = days;
  while (remaining > 0) {
    result = addDays(result, 1);
    const weekday = new Date(result.getTime() + IST_OFFSET_MS).getUTCDay();
    if (weekday !== 0 && weekday !== 6) remaining -= 1;
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Cursor pagination: opaque base64url of `<createdAt ISO>|<id>`, newest first.
// ---------------------------------------------------------------------------------------------

export interface CursorPosition {
  createdAt: Date;
  id: string;
}

export function encodeCursor(position: CursorPosition): string {
  return Buffer.from(`${position.createdAt.toISOString()}|${position.id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined): CursorPosition | null {
  if (!cursor) return null;
  const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  const [at, id] = decoded.split('|');
  const createdAt = at ? new Date(at) : null;
  if (!createdAt || Number.isNaN(createdAt.getTime()) || !id || !/^[0-9a-f-]{36}$/i.test(id)) {
    throw badRequest('The cursor is invalid.');
  }
  return { createdAt, id };
}

/** Prisma `where` fragment for "strictly after the cursor" in `createdAt desc, id desc` order. */
export function afterCursorWhere(position: CursorPosition | null): Record<string, unknown> {
  if (!position) return {};
  return {
    OR: [{ createdAt: { lt: position.createdAt } }, { createdAt: position.createdAt, id: { lt: position.id } }],
  };
}

/** Takes `limit + 1` rows and returns the page plus its `PageInfo`. */
export function pageOf<T extends CursorPosition>(rows: T[], limit: number): { items: T[]; page: PageInfo } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return { items, page: { nextCursor: hasMore && last ? encodeCursor(last) : null, hasMore, limit } };
}
