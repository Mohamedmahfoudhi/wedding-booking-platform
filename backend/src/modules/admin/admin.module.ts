import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { User } from '../../database/entities/user.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { Service } from '../../database/entities/service.entity';
import { Booking } from '../../database/entities/booking.entity';
import { Payment } from '../../database/entities/payment.entity';
import { Review } from '../../database/entities/review.entity';
import { Category } from '../../database/entities/category.entity';
import { VendorInvoice } from '../../database/entities/vendor-invoice.entity';
import { AdminAuditLog } from '../../database/entities/admin-audit-log.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      ProviderProfile,
      Service,
      Booking,
      Payment,
      Review,
      Category,
      VendorInvoice,
      AdminAuditLog,
    ]),
    NotificationsModule,
    ReviewsModule,
    BookingsModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
