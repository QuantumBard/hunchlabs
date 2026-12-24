import { Inject, Module, type OnModuleInit, Optional } from '@nestjs/common';
import { MoneyBatchProgressReader, type MoneyContext } from '@hunchlabs/money';

import { AdminIdentityModule } from '../admin-identity/admin-identity.module';
import { BatchesModule } from '../batches/batches.module';
import { type BatchProgressReader, BatchProgressReaderRegistry } from '../batches/progress/batch-progress.port';
import { AdminMoneyController } from './controllers/admin-money.controller';
import { BuyerController } from './controllers/buyer.controller';
import { CheckoutController, DevMockPaymentsController, PaymentWebhooksController } from './controllers/checkout.controller';
import { SellerFinanceController, SellerFulfilmentController } from './controllers/seller.controller';
import { MONEY_CONTEXT, moneyContextProvider } from './money.providers';

/**
 * Money HTTP surface (Plan 02 §11): checkout, payment webhooks, buyer pre-orders and addresses,
 * seller fulfilment and finance, grievances and the staff money console. The engine itself is
 * `@hunchlabs/money` (shared with the worker); this module only maps HTTP onto it.
 */
@Module({
  imports: [AdminIdentityModule, BatchesModule],
  controllers: [
    CheckoutController,
    DevMockPaymentsController,
    PaymentWebhooksController,
    BuyerController,
    SellerFulfilmentController,
    SellerFinanceController,
    AdminMoneyController,
  ],
  providers: [moneyContextProvider],
  exports: [MONEY_CONTEXT],
})
export class MoneyApiModule implements OnModuleInit {
  constructor(
    @Inject(MONEY_CONTEXT) private readonly ctx: MoneyContext,
    @Optional() private readonly progress?: BatchProgressReaderRegistry,
  ) {}

  /** Committed progress for public batch pages comes from the money engine (excludes HELD / seller-linked). */
  onModuleInit(): void {
    this.progress?.register(new MoneyBatchProgressReader(this.ctx.db) as unknown as BatchProgressReader);
  }
}
