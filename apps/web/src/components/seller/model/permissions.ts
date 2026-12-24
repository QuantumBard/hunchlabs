import type { MeMembershipDto } from '@hunchlabs/contracts';

/** Seller permissions as granted on `/v1/me` memberships (role defaults, Plan 01 §5.4). */
export type SellerPermission =
  | 'workspace:manage'
  | 'member:read'
  | 'member:manage'
  | 'seller_profile:read'
  | 'seller_profile:manage'
  | 'payout_account:manage'
  | 'product:read'
  | 'product:write'
  | 'product:submit'
  | 'media:upload'
  | 'batch:read'
  | 'batch:write'
  | 'batch:submit'
  | 'batch:manage'
  | 'batch:publish'
  | 'batch:cancel'
  | 'preorder:read'
  | 'preorder:read_pii'
  | 'dispatch:manage'
  | 'dispatch:export'
  | 'finance:read'
  | 'grievance:respond'
  | 'billing:read'
  | 'billing:manage';

export function hasPermission(membership: Pick<MeMembershipDto, 'permissions'> | null | undefined, permission: SellerPermission): boolean {
  return Boolean(membership?.permissions.includes(permission));
}

export function isOwner(membership: Pick<MeMembershipDto, 'role'> | null | undefined): boolean {
  return membership?.role === 'OWNER';
}
