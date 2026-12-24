import { Global, Module } from '@nestjs/common';

import { AuditService } from './audit.service';
import { OutboxService } from './outbox.service';
import { PiiHasher } from './pii-hasher.service';

@Global()
@Module({ providers: [OutboxService, AuditService, PiiHasher], exports: [OutboxService, AuditService, PiiHasher] })
export class PlatformModule {}
