/**
 * @deprecated Research-concept permission catalogue (projects, campaigns, reports). Kept only for
 * the apps/web mock workspace screens until they are rewritten against the pre-order API. New code
 * uses `PERMISSIONS` / `ORGANISATION_ROLE_PERMISSIONS` from `./permissions.ts`.
 */
import type { LegacyOrganisationRole } from '@hunchlabs/contracts';

/** @deprecated */
export const LEGACY_PERMISSIONS = {
  WORKSPACE_MANAGE: 'workspace:manage',
  MEMBER_READ: 'member:read',
  MEMBER_MANAGE: 'member:manage',
  PROJECT_READ: 'project:read',
  PROJECT_WRITE: 'project:write',
  PROJECT_ARCHIVE: 'project:archive',
  CAMPAIGN_READ: 'campaign:read',
  CAMPAIGN_WRITE: 'campaign:write',
  CAMPAIGN_SUBMIT: 'campaign:submit',
  CAMPAIGN_PUBLISH: 'campaign:publish',
  CAMPAIGN_LAUNCH: 'campaign:launch',
  CAMPAIGN_MANAGE: 'campaign:manage',
  BILLING_READ: 'billing:read',
  BILLING_MANAGE: 'billing:manage',
  REPORT_READ: 'report:read',
  REPORT_EXPORT: 'report:export',
} as const;

/** @deprecated */
export type LegacyPermission = (typeof LEGACY_PERMISSIONS)[keyof typeof LEGACY_PERMISSIONS];

const ALL_LEGACY: readonly LegacyPermission[] = Object.values(LEGACY_PERMISSIONS);
const L = LEGACY_PERMISSIONS;

/** @deprecated */
export const LEGACY_ORGANISATION_ROLE_PERMISSIONS: Readonly<Record<LegacyOrganisationRole, readonly LegacyPermission[]>> = {
  OWNER: ALL_LEGACY,
  ADMIN: ALL_LEGACY,
  RESEARCHER: [
    L.MEMBER_READ,
    L.PROJECT_READ,
    L.PROJECT_WRITE,
    L.CAMPAIGN_READ,
    L.CAMPAIGN_WRITE,
    L.CAMPAIGN_SUBMIT,
    L.CAMPAIGN_PUBLISH,
    L.CAMPAIGN_LAUNCH,
    L.CAMPAIGN_MANAGE,
    L.REPORT_READ,
    L.REPORT_EXPORT,
  ],
  ANALYST: [L.PROJECT_READ, L.CAMPAIGN_READ, L.REPORT_READ, L.REPORT_EXPORT],
  VIEWER: [L.PROJECT_READ, L.CAMPAIGN_READ, L.REPORT_READ],
};

/** @deprecated */
export function hasLegacyOrganisationPermission(role: LegacyOrganisationRole, permission: LegacyPermission): boolean {
  return LEGACY_ORGANISATION_ROLE_PERMISSIONS[role].includes(permission);
}
