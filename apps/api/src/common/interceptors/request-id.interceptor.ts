import { randomUUID } from 'node:crypto';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { requestId?: string }>();
    const response = http.getResponse<Response>();

    const incomingId = request.header('x-request-id');
    const requestId = incomingId && incomingId.length > 0 ? incomingId : `req_${randomUUID()}`;
    request.requestId = requestId;
    response.setHeader('x-request-id', requestId);

    return next.handle();
  }
}
