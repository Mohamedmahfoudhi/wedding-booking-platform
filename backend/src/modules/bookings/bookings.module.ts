import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsController, ProviderBookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { BookingAutomationService } from './booking-automation.service';
import { Booking } from '../../database/entities/booking.entity';
import { Service } from '../../database/entities/service.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { ServicePackage } from '../../database/entities/service-package.entity';
import { AvailabilityModule } from '../availability/availability.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProvidersModule } from '../providers/providers.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Booking, Service, ProviderProfile, ServicePackage]),
    AvailabilityModule,
    NotificationsModule,
    ProvidersModule,
    PaymentsModule,
  ],
  controllers: [BookingsController, ProviderBookingsController],
  providers: [BookingsService, BookingAutomationService],
  exports: [BookingsService, BookingAutomationService],
})
export class BookingsModule {}
