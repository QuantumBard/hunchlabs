import { HttpStatus } from '@nestjs/common';
import type { ApiErrorCode, PageInfo } from '@hunchlabs/contracts';

import { ApiException } from '../../../common/errors/api.exception';
import type { ApiRequest } from '../../../common/request';

/** Error helpers shared by the seller, catalogue, batch, public and moderation modules. */
export const conflict = (message: string, details?: Record<string, unknown>, code: ApiErrorCode = 'CONFLICT') =>
  new ApiException(HttpStatus.CONFLICT, code, message, details);

export const invalidState = (message: string, details?: Record<string, unknown>) =>
  new ApiException(HttpStatus.CONFLICT, 'INVALID_STATE_TRANSITION', message, details);

export const unprocessable = (
  message: string,
  details?: Record<string, unknown>,
  code: ApiErrorCode = 'SEMANTIC_VALIDATION_ERROR',
) => new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, code, message, details);

export const badRequest = (message: string, details?: Record<string, unknown>, code: ApiErrorCode = 'VALIDATION_ERROR') =>
  new ApiException(HttpStatus.BAD_REQUEST, code, message, details);

export const rateLimited = (message: string, details?: Record<string, unknown>) =>
  new ApiException(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', message, details);

export const serviceUnavailable = (message: string, details?: Record<string, unknown>) =>
  new ApiException(HttpStatus.SERVICE_UNAVAILABLE, 'SERVICE_UNAVAILABLE', message, details);

/** Issue list carried in `details.issues` of 422 responses (`batchValidationIssueSchema` shape). */
export interface ValidationIssue {
  code: string;
  path: string[];
  message: string;
}

export const issue = (code: string, path: string | string[], message: string): ValidationIssue => ({
  code,
  path: Array.isArray(path) ? path : path.split('.').filter((part) => part.length > 0),
  message,
});

/** `{ data, page, requestId }` (contracts `paginatedResponseSchema`). */
export function paginated<T>(request: ApiRequest, data: T[], page: PageInfo): { data: T[]; page: PageInfo; requestId: string } {
  return { data, page, requestId: request.requestId ?? 'req_unknown' };
}

/** `Idempotency-Key` for 🔑 commands (Plan 02 §11 conventions). */
export function requireIdempotencyKey(request: ApiRequest): string {
  const key = request.header('idempotency-key')?.trim();
  if (!key) throw badRequest('This action needs an Idempotency-Key header.', undefined, 'IDEMPOTENCY_KEY_REQUIRED');
  if (key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    throw badRequest('Idempotency-Key must be 1–128 URL-safe characters.', undefined, 'VALIDATION_ERROR');
  }
  return key;
}

export function requestIdOf(request: ApiRequest): string {
  return request.requestId ?? 'req_unknown';
}

/** True for Prisma unique-constraint violations (optionally on a given target column/constraint). */
export function isUniqueViolation(error: unknown, target?: string): boolean {
  const candidate = error as { code?: unknown; meta?: { target?: unknown } } | null;
  if (candidate?.code !== 'P2002') return false;
  if (!target) return true;
  const raw = candidate.meta?.target;
  const targets = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? [raw] : [];
  return targets.some((value) => value.includes(target));
}
