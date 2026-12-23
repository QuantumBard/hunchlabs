import { Controller, Get, Req } from '@nestjs/common';
import { prisma } from '@hunchlabs/database';
import type { Request } from 'express';

@Controller()
export class HealthController {
  @Get('health')
  health(@Req() req: Request & { requestId?: string }) {
    return {
      data: {
        status: 'ok',
        service: 'hunchlabs-api',
        timestamp: new Date().toISOString(),
      },
      requestId: req.requestId ?? 'req_health',
    };
  }

  @Get('ready')
  async ready(@Req() req: Request & { requestId?: string }) {
    await prisma.$queryRaw`SELECT 1`;
    return {
      data: {
        status: 'ready',
        dependencies: { database: 'ok' },
      },
      requestId: req.requestId ?? 'req_ready',
    };
  }
}
