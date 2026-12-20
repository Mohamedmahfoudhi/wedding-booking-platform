import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { Repository } from 'typeorm';
import { Booking, BookingStatus, CancelledBy } from '../../database/entities/booking.entity';
import { NotificationType } from '../../database/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { BookingsService } from './bookings.service';

export const PENDING_REMINDER_HOURS = 24;
export const PENDING_EXPIRY_DAYS = 7;
export const AUTO_COMPLETE_AFTER_DAYS = 7;
const EVENT_REMINDER_DAYS = [30, 7, 1] as const;

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const offset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dayKey(d);
};
const money = (n: number) =>
  `${new Intl.NumberFormat('fr-TN', { maximumFractionDigits: 3 }).format(n)} TND`;

export interface AutomationResult {
  pendingReminders: number;
  expiredRequests: number;
  eventReminders: number;
  autoCompleted: number;
}

/**
 * Daily booking housekeeping so nothing waits on someone remembering:
 * nudge providers about unanswered requests, expire stale ones, remind
 * couples before their event, and complete events the provider forgot.
 */
@Injectable()
export class BookingAutomationService {
  private readonly logger = new Logger(BookingAutomationService.name);

  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    private readonly bookingsService: BookingsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Cron('0 9 * * *')
  async runDaily(): Promise<AutomationResult> {
    return this.run();
  }

  /** `providerIds` limits the run (used when an admin triggers it for some providers). */
  async run(providerIds?: string[]): Promise<AutomationResult> {
    const result: AutomationResult = { pendingReminders: 0, expiredRequests: 0, eventReminders: 0, autoCompleted: 0 };
    const scope = (query: ReturnType<Repository<Booking>['createQueryBuilder']>) =>
      providerIds?.length ? query.andWhere('booking.providerId IN (:...providerIds)', { providerIds }) : query;
    const today = dayKey(new Date());

    // 1. Pending requests: expire stale ones, nudge the provider about the rest
    const pending = await scope(
      this.bookingRepository
        .createQueryBuilder('booking')
        .leftJoinAndSelect('booking.service', 'service')
        .leftJoinAndSelect('booking.provider', 'provider')
        .where('booking.status = :status', { status: BookingStatus.PENDING }),
    ).getMany();

    const expiryCutoff = new Date(Date.now() - PENDING_EXPIRY_DAYS * 86_400_000);
    const reminderCutoff = new Date(Date.now() - PENDING_REMINDER_HOURS * 3_600_000);

    for (const booking of pending) {
      const eventDay = String(booking.eventDate).slice(0, 10);
      if (booking.createdAt < expiryCutoff || eventDay <= today) {
        await this.expireRequest(booking);
        result.expiredRequests++;
      } else if (booking.createdAt < reminderCutoff && !booking.remindersSent?.pending_24h) {
        await this.notificationsService.create(
          booking.provider.userId,
          NotificationType.BOOKING_REMINDER,
          'A couple is waiting for your answer',
          `The request for ${booking.service.name} on ${eventDay} has been waiting more than ${PENDING_REMINDER_HOURS} hours. Requests without an answer expire after ${PENDING_EXPIRY_DAYS} days.`,
          { bookingId: booking.id, kind: 'pending_reminder' },
        );
        await this.markSent(booking, 'pending_24h');
        result.pendingReminders++;
      }
    }

    // 2. Couples: reminders 30, 7 and 1 days before the event
    for (const days of EVENT_REMINDER_DAYS) {
      const key = `event_d${days}`;
      const upcoming = await scope(
        this.bookingRepository
          .createQueryBuilder('booking')
          .leftJoinAndSelect('booking.service', 'service')
          .leftJoinAndSelect('booking.provider', 'provider')
          .where('booking.status = :status', { status: BookingStatus.CONFIRMED })
          .andWhere('booking.clientId IS NOT NULL')
          .andWhere('booking.eventDate = :day', { day: offset(days) }),
      ).getMany();

      for (const booking of upcoming) {
        if (booking.remindersSent?.[key]) continue;
        const due = Math.max(0, Number(booking.total) - Number(booking.amountPaid ?? 0));
        const when = days === 1 ? 'tomorrow' : `in ${days} days`;
        await this.notificationsService.create(
          booking.clientId!,
          NotificationType.BOOKING_REMINDER,
          `${booking.service.name} is ${when}`,
          `Your booking with ${booking.provider.businessName} is ${when} (${String(booking.eventDate).slice(0, 10)}).` +
            (due > 0 ? ` Balance still due: ${money(due)}.` : ''),
          { bookingId: booking.id, kind: key },
        );
        await this.markSent(booking, key);
        result.eventReminders++;
      }
    }

    // 3. Events the provider never marked completed
    const overdue = await scope(
      this.bookingRepository
        .createQueryBuilder('booking')
        .where('booking.status = :status', { status: BookingStatus.CONFIRMED })
        .andWhere('booking.eventDate <= :cutoff', { cutoff: offset(-AUTO_COMPLETE_AFTER_DAYS) }),
    ).getMany();
    for (const booking of overdue) {
      await this.bookingsService.complete(booking.id, booking.providerId);
      result.autoCompleted++;
    }

    if (Object.values(result).some((n) => n > 0)) {
      this.logger.log(`Booking automation: ${JSON.stringify(result)}`);
    }
    return result;
  }

  private async expireRequest(booking: Booking): Promise<void> {
    booking.status = BookingStatus.CANCELLED;
    booking.cancelledBy = CancelledBy.PROVIDER;
    booking.cancellationReason = 'The request expired without an answer from the provider';
    booking.cancelledAt = new Date();
    await this.bookingRepository.save(booking);

    const eventDay = String(booking.eventDate).slice(0, 10);
    if (booking.clientId) {
      await this.notificationsService.create(
        booking.clientId,
        NotificationType.BOOKING_CANCELLED,
        'Your request expired',
        `${booking.provider.businessName} didn't answer your request for ${booking.service.name} on ${eventDay}. The date is free for you to book elsewhere.`,
        { bookingId: booking.id, kind: 'request_expired' },
      );
    }
    await this.notificationsService.create(
      booking.provider.userId,
      NotificationType.BOOKING_CANCELLED,
      'A request expired',
      `The request for ${booking.service.name} on ${eventDay} expired because it wasn't answered in time.`,
      { bookingId: booking.id, kind: 'request_expired' },
    );
  }

  private async markSent(booking: Booking, key: string): Promise<void> {
    const remindersSent = { ...(booking.remindersSent ?? {}), [key]: new Date().toISOString() };
    await this.bookingRepository.update(booking.id, { remindersSent });
    booking.remindersSent = remindersSent;
  }
}
