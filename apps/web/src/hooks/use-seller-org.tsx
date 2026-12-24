'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import type { HunchLabsApi } from '@hunchlabs/api-client';
import type { MeDto, MeMembershipDto } from '@hunchlabs/contracts';
import { StatePanel } from '@hunchlabs/ui';
import { hasPermission, isOwner as isOwnerRole, type SellerPermission } from '@/components/seller/model/permissions';
import { describeApiError, apiRequestId } from '@/lib/api/errors';
import { getBrowserApi } from '@/lib/api/browser';
import { signInHref, useMe } from './use-me';

export interface SellerOrgContextValue {
  orgSlug: string;
  organisationId: string;
  organisationName: string;
  membership: MeMembershipDto;
  memberships: readonly MeMembershipDto[];
  me: MeDto;
  /** API client bound to this organisation (`X-Organisation-Id`). */
  api: HunchLabsApi;
  can: (permission: SellerPermission) => boolean;
  /** OWNER role (payout account, advance requests, ownership transfer). */
  isOwner: boolean;
  /** Base path for links inside the workspace: `/workspace/<slug>`. */
  basePath: string;
  reloadMe: () => Promise<void>;
}

const SellerOrgContext = createContext<SellerOrgContextValue | null>(null);

/**
 * Resolves `/workspace/[orgSlug]` to the signed-in user's membership (from `/v1/me`) and provides
 * an org-bound API client. Authorization is the API's job; this only shapes the UI.
 */
export function SellerOrgProvider({ orgSlug, children }: { orgSlug: string; children: ReactNode }) {
  const { me, loading, error, reload } = useMe();
  const pathname = usePathname() ?? `/workspace/${orgSlug}`;
  const membership = me?.memberships.find((item) => item.organisationSlug === orgSlug) ?? null;
  const organisationId = membership?.organisationId ?? null;

  const value = useMemo<SellerOrgContextValue | null>(() => {
    if (!me || !membership || !organisationId) return null;
    return {
      orgSlug,
      organisationId,
      organisationName: membership.organisationName,
      membership,
      memberships: me.memberships,
      me,
      api: getBrowserApi().withOrganisation(organisationId),
      can: (permission) => hasPermission(membership, permission),
      isOwner: isOwnerRole(membership),
      basePath: `/workspace/${orgSlug}`,
      reloadMe: reload,
    };
  }, [me, membership, organisationId, orgSlug, reload]);

  if (loading) {
    return <StatePanel kind="loading" title="Loading your workspace" description="" className="m-gutter-lg" />;
  }
  if (error) {
    return (
      <div className="p-gutter-lg">
        <StatePanel
          kind="error"
          title="We couldn't load your workspace"
          description={describeApiError(error)}
          requestId={apiRequestId(error) ?? undefined}
          actionLabel="Try again"
          onAction={() => void reload()}
        />
      </div>
    );
  }
  if (!me) {
    return (
      <div className="p-gutter-lg">
        <StatePanel
          kind="permission"
          title="Sign in to continue"
          description="Your maker workspace is available after you sign in."
          actionLabel="Sign in"
          actionHref={signInHref(pathname)}
        />
      </div>
    );
  }
  if (!value) {
    return (
      <div className="p-gutter-lg">
        <StatePanel
          kind="permission"
          title="You're not a member of this workspace"
          description="Ask an owner to invite you, or open one of your own workspaces."
          actionLabel="Your workspaces"
          actionHref="/workspace"
        />
      </div>
    );
  }
  return <SellerOrgContext.Provider value={value}>{children}</SellerOrgContext.Provider>;
}

export function useSellerOrg(): SellerOrgContextValue {
  const context = useContext(SellerOrgContext);
  if (!context) throw new Error('useSellerOrg must be used inside /workspace/[orgSlug]');
  return context;
}

/** Same as {@link useSellerOrg} but `null` outside an organisation (shared shells). */
export function useOptionalSellerOrg(): SellerOrgContextValue | null {
  return useContext(SellerOrgContext);
}
