import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@hunchlabs/contracts';

export interface ApiExceptionBody {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown> | null;
  fieldErrors?: Array<{ path: string; code: string; message: string }>;
}

/** Throw from anywhere in the API to produce the standard error envelope with a stable code. */
export class ApiException extends HttpException {
  constructor(status: HttpStatus, code: ApiErrorCode, message: string, details?: Record<string, unknown> | null) {
    super({ code, message, details: details ?? null } satisfies ApiExceptionBody, status);
  }
}

export const unauthorized = (code: ApiErrorCode, message: string, details?: Record<string, unknown>) =>
  new ApiException(HttpStatus.UNAUTHORIZED, code, message, details);
export const forbidden = (code: ApiErrorCode, message: string, details?: Record<string, unknown>) =>
  new ApiException(HttpStatus.FORBIDDEN, code, message, details);
export const notFound = (message = 'The resource was not found.') => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', message);
