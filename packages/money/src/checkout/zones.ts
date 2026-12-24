/**
 * Delivery zone resolution (Plan 02 §5.2): zones are evaluated in `sortOrder`; the first rule
 * that matches the address wins. Rules are `{states:[…]}`, `{pincodePrefixes:[…]}` or
 * `{pincodes:[…]}` (any combination; a zone matches when any listed criterion matches).
 */
export interface ZoneRow {
  code: string;
  label: string;
  rule: unknown;
  deliveryFeeMinor: bigint;
  estTransitDays: number;
  sortOrder: number;
}

interface ZoneRule {
  states?: unknown;
  pincodePrefixes?: unknown;
  pincodes?: unknown;
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

export function zoneMatches(rule: unknown, address: { stateCode: string; pincode: string }): boolean {
  if (!rule || typeof rule !== 'object') return false;
  const r = rule as ZoneRule;
  const state = address.stateCode.trim().toUpperCase();
  const pin = address.pincode.trim();
  if (strings(r.states).some((s) => s.trim().toUpperCase() === state)) return true;
  if (strings(r.pincodePrefixes).some((p) => p.length > 0 && pin.startsWith(p.trim()))) return true;
  if (strings(r.pincodes).some((p) => p.trim() === pin)) return true;
  return false;
}

export function resolveZone<T extends ZoneRow>(zones: readonly T[], address: { stateCode: string; pincode: string }): T | null {
  const ordered = [...zones].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  return ordered.find((zone) => zoneMatches(zone.rule, address)) ?? null;
}
