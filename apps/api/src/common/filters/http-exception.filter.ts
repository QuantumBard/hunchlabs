import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { API_ERROR_CODES, type ApiErrorCode } from '@hunchlabs/contracts';
import { DomainError, InvalidStateTransitionError } from '@hunchlabs/domain';
import type { Response } from 'express';

import type { ApiRequest } from '../request';

const STATUS_CODES: Partial<Record<number, ApiErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_ERROR',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'VALIDATION_ERROR',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'VALIDATION_ERROR',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'SEMANTIC_VALIDATION_ERROR',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.BAD_GATEWAY]: 'UPSTREAM_ERROR',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

const KNOWN_CODES = new Set<string>(API_ERROR_CODES);

/** Maps every exception to the `{ error: { code, message, details }, requestId }` envelope. */
@Catch()
export class HttpExceptionEnvelopeFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpExceptionEnvelopeFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<ApiRequest>();
    const requestId = request.requestId ?? 'req_unknown';

    const send = (status: number, error: Record<string, unknown>) => {
      if (!response.headersSent) response.status(status).json({ error: { details: null, ...error }, requestId });
    };

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const normalized = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : { message: String(body) };
      const code = typeof normalized.code === 'string' && KNOWN_CODES.has(normalized.code) ? normalized.code : (STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_ERROR'));
      const rawMessage = normalized.message;
      const message = Array.isArray(rawMessage) ? rawMessage.join('; ') : typeof rawMessage === 'string' ? rawMessage : exception.message;
      send(status, {
        code,
        message,
        ...(normalized.fieldErrors ? { fieldErrors: normalized.fieldErrors } : {}),
        details: (normalized.details as Record<string, unknown> | undefined) ?? null,
      });
      return;
    }

    if (exception instanceof InvalidStateTransitionError) {
      send(HttpStatus.CONFLICT, { code: 'INVALID_STATE_TRANSITION', message: exception.message });
      return;
    }

    if (exception instanceof DomainError) {
      const code = KNOWN_CODES.has(exception.code) ? exception.code : 'SEMANTIC_VALIDATION_ERROR';
      send(HttpStatus.UNPROCESSABLE_ENTITY, { code, message: exception.message, details: { domainCode: exception.code } });
      return;
    }

    const prismaCode = (exception as { code?: unknown } | null)?.code;
    if (prismaCode === 'P2002') {
      send(HttpStatus.CONFLICT, { code: 'CONFLICT', message: 'The resource already exists.' });
      return;
    }

    this.logger.error(`Unhandled error on ${request.method} ${request.path} (${requestId})`, exception instanceof Error ? exception.stack : String(exception));
    send(HttpStatus.INTERNAL_SERVER_ERROR, { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' });
  }
}
