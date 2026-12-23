import type { OrganisationRole, PlatformRole } from '@hunchlabs/contracts';

export const PERMISSIONS = {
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

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_ORG_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

export const ORGANISATION_ROLE_PERMISSIONS: Record<OrganisationRole, readonly Permission[]> = {
  OWNER: ALL_ORG_PERMISSIONS,
  ADMIN: ALL_ORG_PERMISSIONS,
  RESEARCHER: [
    PERMISSIONS.MEMBER_READ,
    PERMISSIONS.PROJECT_READ,
    PERMISSIONS.PROJECT_WRITE,
    PERMISSIONS.CAMPAIGN_READ,
    PERMISSIONS.CAMPAIGN_WRITE,
    PERMISSIONS.CAMPAIGN_SUBMIT,
    PERMISSIONS.CAMPAIGN_PUBLISH,
    PERMISSIONS.CAMPAIGN_LAUNCH,
    PERMISSIONS.CAMPAIGN_MANAGE,
    PERMISSIONS.REPORT_READ,
    PERMISSIONS.REPORT_EXPORT,
  ],
  ANALYST: [
    PERMISSIONS.PROJECT_READ,
    PERMISSIONS.CAMPAIGN_READ,
    PERMISSIONS.REPORT_READ,
    PERMISSIONS.REPORT_EXPORT,
  ],
  VIEWER: [PERMISSIONS.PROJECT_READ, PERMISSIONS.CAMPAIGN_READ, PERMISSIONS.REPORT_READ],
};

export function hasOrganisationPermission(role: OrganisationRole, permission: Permission): boolean {
  return ORGANISATION_ROLE_PERMISSIONS[role].includes(permission);
}

export interface AuthenticatedActor {
  userId: string;
  authSubjectId: string;
  platformRoles: readonly PlatformRole[];
  mfaVerified: boolean;
}

export interface TenantContext {
  organisationId: string;
  userId: string;
  role: OrganisationRole;
  permissions: readonly Permission[];
}
