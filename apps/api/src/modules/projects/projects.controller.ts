import { Body, Controller, Get, Post, Req, UseGuards, UsePipes } from '@nestjs/common';
import { type CreateProjectInput, createProjectSchema } from '@hunchlabs/contracts';
import type { Request } from 'express';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';

@Controller('projects')
@UseGuards(TenantContextGuard)
export class ProjectsController {
  @Get()
  listProjects(@Req() req: Request & { requestId?: string }) {
    return {
      data: [],
      page: { nextCursor: null, hasMore: false, limit: 20 },
      requestId: req.requestId ?? 'req_projects',
    };
  }

  @Post()
  @UsePipes(new ZodValidationPipe(createProjectSchema))
  createProject(@Body() body: CreateProjectInput, @Req() req: Request & { requestId?: string }) {
    return {
      data: {
        id: '00000000-0000-0000-0000-000000000000',
        name: body.name,
        stage: body.stage,
        status: 'ACTIVE',
      },
      requestId: req.requestId ?? 'req_project_create',
    };
  }
}
