import type { AuthenticatedActor, TenantContext } from '@hunchlabs/auth';
import type { Request } from 'express';

import type { VerifiedAccessToken } from '../modules/identity/jwt/supabase-jwt.verifier';

/** Express request as seen after the identity pipeline (Plan 01 §6.3). */
export interface ApiRequest extends Request {
  requestId?: string;
  accessToken?: VerifiedAccessToken;
  actor?: AuthenticatedActor;
  tenant?: TenantContext;
}
