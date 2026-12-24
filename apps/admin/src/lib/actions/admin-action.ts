'use server';

import { HttpClient } from '@hunchlabs/api-client';
import { revalidatePath } from 'next/cache';

import { classifyApiError } from '../api/errors';
import { loadGate } from '../auth/session';
import { safeNextPath } from '../auth/staff-gate';
import { serverEnv } from '../env';
import { buildActionPath, routeSpec, isAdminActionRoute } from './routes';
import type { AdminActionInput, AdminActionResult } from './types';

const IDEMPOTENCY_KEY = /^[A-Za-z0-9-]{16,64}$/;

function failure(code: string, message: string, extra: Partial<Extract<AdminActionResult, { ok: false }>> = {}): AdminActionResult {
  return { ok: false, status: 0, code, message, requestId: null, details: null, fieldErrors: [], stepUp: false, missingEndpoint: false, ...extra };
}

/**
 * The console's only mutation path. Runs on the server with the staff member's session: the
 * gate must pass (aal2 + platform role), the route must be on the allowlist and the body must
 * match the contract. The API enforces permissions, step-up and maker-checker again; a
 * `STEP_UP_REQUIRED` answer comes back as `stepUp: true` so the form can re-verify TOTP and
 * retry with the same idempotency key.
 */
export async function runAdminAction(input: AdminActionInput): Promise<AdminActionResult> {
  if (!input || !isAdminActionRoute(input.route)) return failure('VALIDATION_ERROR', 'Unknown admin action.');
  const path = buildActionPath(input.route, input.params ?? {});
  if (!path) return failure('VALIDATION_ERROR', 'Invalid action parameters.');
  const spec = routeSpec(input.route);
  if (spec.idempotent && (typeof input.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY.test(input.idempotencyKey))) {
    return failure('VALIDATION_ERROR', 'Missing idempotency key.');
  }

  const { result, accessToken } = await loadGate();
  if (result.kind !== 'ok' || !accessToken) {
    return failure(result.kind === 'mfa' ? 'MFA_REQUIRED' : 'UNAUTHORIZED', 'Your staff session has ended. Sign in again.', {
      status: 401,
      stepUp: result.kind === 'mfa',
    });
  }

  const http = new HttpClient({
    baseUrl: serverEnv().apiBaseUrl,
    getAccessToken: () => accessToken,
    fetch: (url, init) => fetch(url, { ...init, cache: 'no-store' }),
  });
  try {
    const data = await http.call<unknown>(
      { method: 'POST', path, body: input.body ?? {}, requestSchema: spec.schema, idempotent: spec.idempotent ?? false },
      spec.idempotent ? { idempotencyKey: input.idempotencyKey } : {},
    );
    revalidatePath(safeNextPath(input.revalidate));
    return { ok: true, data: data ?? null };
  } catch (caught) {
    const error = classifyApiError(caught, `POST /v1${path}`);
    return failure(error.code, error.message, {
      status: error.status,
      requestId: error.requestId,
      details: error.details,
      fieldErrors: error.fieldErrors,
      stepUp: error.kind === 'step-up',
      missingEndpoint: error.kind === 'missing-endpoint',
    });
  }
}
