import { Module } from '@nestjs/common';
import { HealthModule } from './modules/health/health.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';

@Module({
  imports: [HealthModule, WorkspaceModule, ProjectsModule, CampaignsModule],
})
export class AppModule {}
