import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';
import { ReviewRemindersService } from './review-reminders.service';
import { Review } from '../../database/entities/review.entity';
import { Booking } from '../../database/entities/booking.entity';
import { Service } from '../../database/entities/service.entity';
import { ProvidersModule } from '../providers/providers.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Review, Booking, Service]),
    ProvidersModule,
    NotificationsModule,
  ],
  controllers: [ReviewsController],
  providers: [ReviewsService, ReviewRemindersService],
  exports: [ReviewsService, ReviewRemindersService],
})
export class ReviewsModule {}
