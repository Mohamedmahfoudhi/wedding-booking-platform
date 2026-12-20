import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubscriptionPlan } from '../../database/entities/subscription-plan.entity';
import { VendorInvoice } from '../../database/entities/vendor-invoice.entity';
import { PlatformSetting } from '../../database/entities/platform-setting.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { Service } from '../../database/entities/service.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProvidersModule } from '../providers/providers.module';
import { BillingService } from './billing.service';
import { AdminBillingController, ProviderBillingController } from './billing.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([SubscriptionPlan, VendorInvoice, PlatformSetting, ProviderProfile, Service]),
    NotificationsModule,
    ProvidersModule,
  ],
  controllers: [ProviderBillingController, AdminBillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
