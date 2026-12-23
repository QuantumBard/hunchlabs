import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard';

@Controller('organisations')
export class WorkspaceController {
  @Get()
  @UseGuards(TenantContextGuard)
  listMemberships(@Req() req: Request & { requestId?: string }) {
    return {
      data: [],
      requestId: req.requestId ?? 'req_workspace',
    };
  }
}
