import { PLATFORM_PERMISSIONS as P, type PlatformPermission } from '@hunchlabs/auth';

export type NavGroup = 'Overview' | 'Trust & safety' | 'Money' | 'People' | 'Governance';

export interface NavItem {
  href: string;
  label: string;
  group: NavGroup;
  /** Shown when the staff member holds any of these; empty = every staff member. */
  anyOf: readonly PlatformPermission[];
}

/** Console sections (Plan 02 §12.2, Plan 01 T16), filtered by platform permissions. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Overview', group: 'Overview', anyOf: [] },
  { href: '/moderation', label: 'Moderation queues', group: 'Trust & safety', anyOf: [P.MODERATION_DECIDE] },
  { href: '/kyb', label: 'Seller KYB', group: 'Trust & safety', anyOf: [P.MODERATION_DECIDE, P.SELLER_MANAGE] },
  { href: '/listings', label: 'Listings', group: 'Trust & safety', anyOf: [P.MODERATION_DECIDE, P.CATALOG_MANAGE] },
  { href: '/batches', label: 'Batch terms', group: 'Trust & safety', anyOf: [P.MODERATION_DECIDE, P.BATCH_INTERVENE] },
  { href: '/risk', label: 'Risk queue', group: 'Trust & safety', anyOf: [P.RISK_DECIDE] },
  { href: '/grievances', label: 'Grievances', group: 'Trust & safety', anyOf: [P.GRIEVANCE_MANAGE] },
  { href: '/refunds', label: 'Refunds', group: 'Money', anyOf: [P.REFUND_EXECUTE, P.FINANCE_READ] },
  { href: '/payouts', label: 'Payout approvals', group: 'Money', anyOf: [P.PAYOUT_APPROVE, P.FINANCE_READ] },
  { href: '/reconciliation', label: 'Reconciliation', group: 'Money', anyOf: [P.FINANCE_READ] },
  { href: '/chargebacks', label: 'Chargebacks', group: 'Money', anyOf: [P.FINANCE_READ] },
  { href: '/users', label: 'Users', group: 'People', anyOf: [P.USER_READ] },
  { href: '/growth', label: 'Invites & waitlist', group: 'People', anyOf: [P.SELLER_MANAGE] },
  { href: '/recovery', label: 'Recovery requests', group: 'People', anyOf: [P.USER_RECOVER] },
  { href: '/staff', label: 'Staff & roles', group: 'People', anyOf: [P.STAFF_MANAGE] },
  { href: '/audit', label: 'Audit log', group: 'Governance', anyOf: [P.AUDIT_READ] },
];

export function canSee(item: Pick<NavItem, 'anyOf'>, permissions: readonly string[]): boolean {
  return item.anyOf.length === 0 || item.anyOf.some((permission) => permissions.includes(permission));
}

export function visibleNav(permissions: readonly string[]): NavItem[] {
  return NAV_ITEMS.filter((item) => canSee(item, permissions));
}

export function groupNav(items: readonly NavItem[]): Array<{ group: NavGroup; items: NavItem[] }> {
  const groups: Array<{ group: NavGroup; items: NavItem[] }> = [];
  for (const item of items) {
    const existing = groups.find((entry) => entry.group === item.group);
    if (existing) existing.items.push(item);
    else groups.push({ group: item.group, items: [item] });
  }
  return groups;
}

/** Permissions a section page requires (same rule as its nav entry). */
export function sectionPermissions(href: string): readonly PlatformPermission[] {
  const item = NAV_ITEMS.find((entry) => entry.href === href);
  if (!item) throw new Error(`Unknown console section ${href}`);
  return item.anyOf;
}

/** Longest matching section for the active-link highlight. */
export function activeSection(pathname: string | null, items: readonly NavItem[]): string | null {
  if (!pathname) return null;
  let best: string | null = null;
  for (const item of items) {
    const matches = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (matches && (best === null || item.href.length > best.length)) best = item.href;
  }
  return best;
}
