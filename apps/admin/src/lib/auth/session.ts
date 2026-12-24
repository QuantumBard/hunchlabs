import type { PlatformPermission } from '@hunchlabs/auth';
import { createApiClient } from '@hunchlabs/api-client';
import type { MeDto } from '@hunchlabs/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { allowedStaffSignInMethods, serverEnv } from '../env';
import { createSupabaseServerClient } from '../supabase/server';
import { PATH_HEADER } from './path-header';
import { evaluateStaffGate, type GateClaims, gateRedirect, type StaffContext, type StaffGateResult } from './staff-gate';


export interface GateSnapshot {
  result: StaffGateResult;
  accessToken: string | null;
  me: MeDto | null;
}

function toGateClaims(raw: Record<string, unknown> | null | undefined): GateClaims | null {
  if (!raw || typeof raw['sub'] !== 'string') return null;
  const amr = Array.isArray(raw['amr'])
    ? (raw['amr'] as unknown[]).flatMap((entry) =>
        entry && typeof entry === 'object' && typeof (entry as { method?: unknown }).method === 'string'
          ? [{ method: (entry as { method: string }).method, timestamp: Number((entry as { timestamp?: unknown }).timestamp) }]
          : [],
      )
    : [];
  return {
    sub: raw['sub'],
    email: typeof raw['email'] === 'string' && raw['email'] ? raw['email'].toLowerCase() : null,
    aal: typeof raw['aal'] === 'string' ? raw['aal'] : 'aal1',
    amr,
  };
}

async function fetchMe(accessToken: string): Promise<MeDto | 'error'> {
  try {
    const api = createApiClient({
      baseUrl: serverEnv().apiBaseUrl,
      getAccessToken: () => accessToken,
      fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
    });
    return await api.identity.me();
  } catch {
    return 'error';
  }
}

/**
 * One gate evaluation per request (React `cache`), shared by the layout, the page and any server
 * component below them. Claims come from `getClaims()` (verified against the project's JWKS).
 */
export const loadGate = cache(async (): Promise<GateSnapshot> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = toGateClaims(data?.claims as Record<string, unknown> | undefined);
  if (!claims) return { result: { kind: 'signed-out' }, accessToken: null, me: null };

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token ?? null;
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const me = accessToken ? await fetchMe(accessToken) : 'error';
  const env = serverEnv();
  const result = evaluateStaffGate({
    claims,
    nextLevel: aal?.nextLevel ?? null,
    me,
    staffDomains: env.staffDomains,
    allowedSignInMethods: allowedStaffSignInMethods(),
    nowSec: Math.floor(Date.now() / 1000),
    maxAgeSec: env.staffSessionMaxAgeSec,
  });
  return { result, accessToken, me: me === 'error' ? null : me };
});

export async function currentPath(): Promise<string> {
  return (await headers()).get(PATH_HEADER) ?? '/';
}

export interface StaffRequestContext {
  staff: StaffContext;
  accessToken: string;
  /** Whether the staff member holds any of the section's permissions. */
  allowed: boolean;
}

/**
 * Every console page calls this before loading data (Plan 01 §7.3: no data without aal2 and a
 * platform role). Non-staff, aal1, unprovisioned or expired sessions are redirected.
 */
export async function requireStaff(options: { anyOf?: readonly PlatformPermission[] } = {}): Promise<StaffRequestContext> {
  const { result, accessToken } = await loadGate();
  if (result.kind !== 'ok' || !accessToken) {
    redirect(gateRedirect(result.kind === 'ok' ? { kind: 'signed-out' } : result, await currentPath()));
  }
  const anyOf = options.anyOf ?? [];
  const allowed = anyOf.length === 0 || anyOf.some((permission) => result.staff.permissions.includes(permission));
  return { staff: result.staff, accessToken, allowed };
}
