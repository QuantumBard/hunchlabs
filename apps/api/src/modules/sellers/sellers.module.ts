import { Module } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';

import { API_ENV } from '../../config/api-config.module';
import { StorageModule } from '../catalog/storage/storage.module';
import { ModerationCoreModule } from '../moderation/core/moderation-core.module';
import { OrganisationsController } from './controllers/organisations.controller';
import { AgreementsController, PayoutAccountsController } from './controllers/payout-accounts.controller';
import { SellerProfileController } from './controllers/seller-profile.controller';
import { KycChecksService } from './kyc/kyc-checks.service';
import { createKycProvider, KYC_PROVIDER } from './kyc/kyc.provider';
import { AgreementsService } from './services/agreements.service';
import { KybDocumentsService } from './services/kyb-documents.service';
import { OrganisationsService } from './services/organisations.service';
import { PayoutAccountsService } from './services/payout-accounts.service';
import { SellerAccessService } from './services/seller-access.service';
import { SellerAdminService } from './services/seller-admin.service';
import { SellerPolicyService } from './services/seller-policy.service';
import { SellerProfileService } from './services/seller-profile.service';
import { FieldCipher } from './shared/field-cipher';

/**
 * Seller onboarding and KYB (Plan 02 M1, §3, §11.1): organisations, seller profile, provider
 * checks (`KycProviderPort`, mock by default), KYB documents and licences (private storage),
 * payout accounts and agreements. Relies on the global Identity, Platform and Growth modules.
 */
@Module({
  imports: [StorageModule, ModerationCoreModule],
  controllers: [OrganisationsController, SellerProfileController, PayoutAccountsController, AgreementsController],
  providers: [
    { provide: KYC_PROVIDER, inject: [API_ENV], useFactory: (env: ApiEnv) => createKycProvider(env) },
    FieldCipher,
    KycChecksService,
    SellerPolicyService,
    SellerAccessService,
    OrganisationsService,
    SellerProfileService,
    KybDocumentsService,
    PayoutAccountsService,
    AgreementsService,
    SellerAdminService,
  ],
  exports: [
    SellerPolicyService,
    SellerProfileService,
    SellerAdminService,
    FieldCipher,
    SellerAccessService,
    KybDocumentsService,
    PayoutAccountsService,
    AgreementsService,
  ],
})
export class SellersModule {}
