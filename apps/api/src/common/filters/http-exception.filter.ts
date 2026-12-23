import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { DomainError } from '@hunchlabs/domain';
import type { Request, Response } from 'express';

@Catch()
export class HttpExceptionEnvelopeFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = request.requestId ?? 'req_unknown';

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const normalized =
        typeof body === 'object' && body !== null
          ? (body as Record<string, unknown>)
          : { message: String(body) };

      response.status(status).json({
        error: {
          code: (normalized.code as string | undefined) ?? 'VALIDATION_ERROR',
          message: (normalized.message as string | undefined) ?? exception.message,
          fieldErrors: normalized.fieldErrors,
          details: null,
        },
        requestId,
      });
      return;
    }

    if (exception instanceof DomainError) {
      const status =
        exception.code === 'CAMPAIGN_NOT_FOUND'
          ? HttpStatus.NOT_FOUND
          : HttpStatus.UNPROCESSABLE_ENTITY;
      response.status(status).json({
        error: {
          code: 'SEMANTIC_VALIDATION_ERROR',
          message: exception.message,
          details: { domainCode: exception.code },
        },
        requestId,
      });
      return;
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
        details: null,
      },
      requestId,
    });
  }
}
