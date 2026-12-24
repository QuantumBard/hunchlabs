import type { AdminActionRoute } from './routes';

export interface AdminActionInput {
  route: AdminActionRoute;
  params: Record<string, string>;
  body: unknown;
  /** Required for 🔑 routes; reuse it when retrying the same intent after step-up. */
  idempotencyKey?: string;
  /** Page path to revalidate after success. */
  revalidate: string;
}

export type AdminActionResult =
  | { ok: true; data: unknown }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      requestId: string | null;
      details: Record<string, unknown> | null;
      fieldErrors: ReadonlyArray<{ path: string; message: string }>;
      /** 401 STEP_UP_REQUIRED / MFA_REQUIRED: re-verify TOTP, then retry. */
      stepUp: boolean;
      /** The API does not serve this route yet. */
      missingEndpoint: boolean;
    };

export type AdminAction = (input: AdminActionInput) => Promise<AdminActionResult>;
