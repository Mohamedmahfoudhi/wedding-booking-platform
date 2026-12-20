import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { IsNull, Repository } from 'typeorm';
import { Booking, BookingStatus } from '../../database/entities/booking.entity';
import { NotificationType } from '../../database/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';

const REMIND_AFTER_DAYS = 2;
const STOP_AFTER_DAYS = 60;

const dayOffset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Closes the review loop:
 * - 2 days after a completed event, asks the couple for a review;
 * - 2 days after a confirmed event the provider hasn't completed yet, asks the
 *   provider to mark it completed (reviews open only once it is).
 * Each reminder is sent once per booking.
 */
@Injectable()
export class ReviewRemindersService {
  private readonly logger = new Logger(ReviewRemindersService.name);

  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Cron('0 10 * * *')
  async runDaily(): Promise<{ reviewRequests: number; completionReminders: number }> {
    return this.sendReminders();
  }

  /** `providerIds` limits the run (used when an admin triggers it for some providers). */
  async sendReminders(providerIds?: string[]): Promise<{ reviewRequests: number; completionReminders: number }> {
    const latest = dayOffset(-REMIND_AFTER_DAYS);
    const earliest = dayOffset(-STOP_AFTER_DAYS);

    // Couples: completed, not reviewed, not reminded yet
    const toReview = await this.bookingRepository
      .createQueryBuilder('booking')
      .leftJoin('booking.review', 'review')
      .leftJoinAndSelect('booking.service', 'service')
      .leftJoinAndSelect('booking.provider', 'provider')
      .where('booking.status = :status', { status: BookingStatus.COMPLETED })
      .andWhere('booking.clientId IS NOT NULL')
      .andWhere('review.id IS NULL')
      .andWhere('booking.reviewReminderSentAt IS NULL')
      .andWhere('booking.eventDate BETWEEN :earliest AND :latest', { earliest, latest })
      .andWhere(providerIds?.length ? 'booking.providerId IN (:...providerIds)' : '1=1', { providerIds })
      .getMany();

    for (const booking of toReview) {
      await this.notificationsService.create(
        booking.clientId!,
        NotificationType.BOOKING_REMINDER,
        `How was ${booking.service.name}?`,
        `Tell other couples about your experience with ${booking.provider.businessName}. It takes a minute and helps them choose.`,
        { bookingId: booking.id, kind: 'review_request' },
      );
      await this.bookingRepository.update(booking.id, { reviewReminderSentAt: new Date() });
    }

    // Providers: event passed, still confirmed, not reminded yet
    const toComplete = await this.bookingRepository.find({
      where: {
        status: BookingStatus.CONFIRMED,
        completionReminderSentAt: IsNull(),
      },
      relations: ['service', 'provider'],
    });
    const overdue = toComplete.filter((b) => {
      if (providerIds?.length && !providerIds.includes(b.providerId)) return false;
      const day = String(b.eventDate).slice(0, 10);
      return day >= earliest && day <= latest;
    });

    for (const booking of overdue) {
      await this.notificationsService.create(
        booking.provider.userId,
        NotificationType.BOOKING_REMINDER,
        'Mark your event as completed',
        `${booking.service.name} for ${booking.clientName || 'your client'} took place on ${String(booking.eventDate).slice(0, 10)}. Mark it as completed so the couple can leave a review.`,
        { bookingId: booking.id, kind: 'completion_reminder' },
      );
      await this.bookingRepository.update(booking.id, { completionReminderSentAt: new Date() });
    }

    if (toReview.length || overdue.length) {
      this.logger.log(`Review loop: ${toReview.length} review request(s), ${overdue.length} completion reminder(s)`);
    }
    return { reviewRequests: toReview.length, completionReminders: overdue.length };
  }
}
