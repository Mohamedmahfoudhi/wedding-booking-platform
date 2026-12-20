import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AvailabilityController,
  ProviderAvailabilityController,
  ProviderScheduleController,
} from './availability.controller';
import { ProvidersModule } from '../providers/providers.module';
import { AvailabilityService } from './availability.service';
import { Availability } from '../../database/entities/availability.entity';
import { BlockedDate } from '../../database/entities/blocked-date.entity';
import { Booking } from '../../database/entities/booking.entity';
import { Service } from '../../database/entities/service.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Availability, BlockedDate, Booking, Service]), ProvidersModule],
  controllers: [AvailabilityController, ProviderAvailabilityController, ProviderScheduleController],
  providers: [AvailabilityService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
