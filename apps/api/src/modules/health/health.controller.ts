import { Controller, Get, HttpStatus, Inject, Req, Res } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';
import type { Response } from 'express';

import type { ApiRequest } from '../../common/request';
import { API_ENV } from '../../config/api-config.module';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { Public } from '../identity/decorators';
import { RedisPing } from './redis-ping';

@Controller()
@Public()
export class HealthController {
  private readonly redis: RedisPing;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {
    this.redis = new RedisPing(env.REDIS_URL);
  }

  /** Liveness: no dependencies. */
  @Get('health')
  health(@Req() request: ApiRequest) {
    return {
      data: {
        status: 'ok',
        service: 'hunchlabs-api',
        gitSha: this.env.GIT_SHA ?? null,
        timestamp: new Date().toISOString(),
      },
      requestId: request.requestId ?? 'req_health',
    };
  }

  /** Readiness: database and Redis reachable (503 otherwise). */
  @Get('ready')
  async ready(@Req() request: ApiRequest, @Res({ passthrough: true }) response: Response) {
    const [database, redis] = await Promise.all([
      this.prisma.$queryRaw`SELECT 1`.then(
        () => 'ok' as const,
        () => 'error' as const,
      ),
      this.redis.ping().then(
        (ok) => (ok ? ('ok' as const) : ('error' as const)),
        () => 'error' as const,
      ),
    ]);
    const ready = database === 'ok' && redis === 'ok';
    response.status(ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      data: { status: ready ? 'ready' : 'not_ready', gitSha: this.env.GIT_SHA ?? null, dependencies: { database, redis } },
      requestId: request.requestId ?? 'req_ready',
    };
  }
}
