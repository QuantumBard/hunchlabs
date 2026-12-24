import type { INestApplication } from '@nestjs/common';
import { type ApiEnv, resolveAllowedOrigins } from '@hunchlabs/config';

import { HttpExceptionEnvelopeFilter } from './common/filters/http-exception.filter';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor';

/** Headers browsers may send cross-origin (Plan 01 §18 C1-9). */
export const CORS_ALLOWED_HEADERS = [
  'Authorization',
  'Content-Type',
  'X-Organisation-Id',
  'X-Request-Id',
  'X-Device-Id',
  'Idempotency-Key',
];

/** Shared by main.ts and the integration tests so both run the same pipeline. */
export function configureApp(app: INestApplication, env: ApiEnv): void {
  app.setGlobalPrefix('v1');
  app.useGlobalInterceptors(new RequestIdInterceptor());
  app.useGlobalFilters(new HttpExceptionEnvelopeFilter());
  // Bearer tokens only: no cookies, so credentials are never allowed cross-origin.
  app.enableCors({
    origin: resolveAllowedOrigins(env),
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: CORS_ALLOWED_HEADERS,
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
}
