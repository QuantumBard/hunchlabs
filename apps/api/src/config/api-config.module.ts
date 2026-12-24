import { Global, Module } from '@nestjs/common';
import { apiEnvSchema, type ApiEnv, validateEnv } from '@hunchlabs/config';

/** DI token for the validated API environment. */
export const API_ENV = Symbol('API_ENV');

export function loadApiEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  return validateEnv(apiEnvSchema, source);
}

/**
 * Validates the environment once at boot (fails fast on bad config). Tests use
 * `ApiConfigModule.forEnv(env)` to inject an explicit environment.
 */
@Global()
@Module({})
export class ApiConfigModule {
  static forEnv(env: ApiEnv) {
    return {
      module: ApiConfigModule,
      providers: [{ provide: API_ENV, useValue: env }],
      exports: [API_ENV],
    };
  }

  static fromProcessEnv() {
    return ApiConfigModule.forEnv(loadApiEnv());
  }
}
