import { Global, Module } from '@nestjs/common';

import { BatchProgressReaderRegistry } from './batch-progress.port';
import { PrismaBatchProgressReader } from './prisma-batch-progress.reader';

/**
 * Global so any module (money, worker-facing services) can inject the registry without
 * importing the batches module. The money module calls
 * `registry.register(ledgerReader)` to replace the default row-based reader.
 */
@Global()
@Module({
  providers: [
    PrismaBatchProgressReader,
    {
      provide: BatchProgressReaderRegistry,
      inject: [PrismaBatchProgressReader],
      useFactory: (fallback: PrismaBatchProgressReader) => new BatchProgressReaderRegistry(fallback),
    },
  ],
  exports: [BatchProgressReaderRegistry],
})
export class BatchProgressModule {}
