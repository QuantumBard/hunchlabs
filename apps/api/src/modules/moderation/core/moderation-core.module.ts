import { Module } from '@nestjs/common';

import { IdempotencyService } from '../../sellers/shared/idempotency.service';
import { ModerationCaseService } from './moderation-case.service';

/**
 * Dependency-free building blocks shared by the seller, catalogue, batch, public and admin
 * modules (no imports of those modules, so there is no cycle).
 */
@Module({
  providers: [ModerationCaseService, IdempotencyService],
  exports: [ModerationCaseService, IdempotencyService],
})
export class ModerationCoreModule {}
