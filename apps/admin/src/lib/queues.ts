import type { AdminQueue } from '@hunchlabs/contracts';

import { canSee, NAV_ITEMS } from './nav';

export interface QueueSection {
  queue: AdminQueue;
  label: string;
  href: string;
  /** Console section whose permissions apply. */
  section: string;
}

/** Plan 02 §11.6 queues and the console section that works each one. */
export const QUEUE_SECTIONS: readonly QueueSection[] = [
  { queue: 'seller-kyb', label: 'Seller KYB', href: '/kyb', section: '/kyb' },
  { queue: 'products', label: 'Listings', href: '/listings', section: '/listings' },
  { queue: 'batch-terms', label: 'Batch terms', href: '/batches', section: '/batches' },
  { queue: 'media', label: 'Media', href: '/moderation?queue=media', section: '/moderation' },
  { queue: 'risk', label: 'Risk signals', href: '/risk', section: '/risk' },
  { queue: 'grievances', label: 'Grievances', href: '/grievances', section: '/grievances' },
  { queue: 'refund-failures', label: 'Failed refunds', href: '/refunds', section: '/refunds' },
  { queue: 'payout-approvals', label: 'Payout approvals', href: '/payouts', section: '/payouts' },
  { queue: 'chargebacks', label: 'Chargebacks', href: '/chargebacks', section: '/chargebacks' },
];

export function visibleQueues(permissions: readonly string[]): QueueSection[] {
  return QUEUE_SECTIONS.filter((entry) => {
    const item = NAV_ITEMS.find((nav) => nav.href === entry.section);
    return item !== undefined && canSee(item, permissions);
  });
}

/** Moderation queues and where their case pages live. */
export const MODERATION_QUEUES = [
  { queue: 'seller-kyb', label: 'Seller KYB', caseHref: (caseId: string) => `/kyb/${caseId}` },
  { queue: 'products', label: 'Listings', caseHref: (caseId: string) => `/listings/${caseId}` },
  { queue: 'batch-terms', label: 'Batch terms', caseHref: (caseId: string) => `/batches/${caseId}` },
  { queue: 'media', label: 'Media', caseHref: (caseId: string) => `/moderation/${caseId}` },
] as const satisfies ReadonlyArray<{ queue: AdminQueue; label: string; caseHref: (caseId: string) => string }>;
