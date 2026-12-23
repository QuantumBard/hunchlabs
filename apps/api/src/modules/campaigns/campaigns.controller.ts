import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { type CreateCampaignInput, createCampaignSchema } from '@hunchlabs/contracts';
import type { Request } from 'express';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';

@Controller()
@UseGuards(TenantContextGuard)
export class CampaignsController {
  @Post('projects/:projectId/campaigns')
  createDraft(
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(createCampaignSchema)) body: CreateCampaignInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return {
      data: {
        id: '00000000-0000-0000-0000-000000000000',
        projectId,
        name: body.name,
        status: 'DRAFT',
      },
      requestId: req.requestId ?? 'req_campaign_create',
    };
  }
}
