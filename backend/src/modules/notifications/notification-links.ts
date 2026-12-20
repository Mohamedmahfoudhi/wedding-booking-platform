import { NotificationType } from '../../database/entities/notification.entity';
import { UserRole } from '../../database/entities/user.entity';

/** Where an emailed notification should take its reader (mirrors the web app's bell). */
export function notificationEmailAction(
  type: NotificationType,
  role: UserRole,
  data?: Record<string, unknown>,
): { label: string; path: string } | undefined {
  const isProvider = role === UserRole.PROVIDER;
  const bookingId = typeof data?.bookingId === 'string' ? data.bookingId : undefined;
  const serviceId = typeof data?.serviceId === 'string' ? data.serviceId : undefined;
  const kind = typeof data?.kind === 'string' ? data.kind : undefined;

  switch (type) {
    case NotificationType.BOOKING_REMINDER:
      if (kind === 'review_request') return { label: 'Leave a review', path: '/account/bookings' };
      if (kind === 'completion_reminder')
        return { label: 'Open the booking', path: bookingId ? `/provider/bookings?id=${bookingId}` : '/provider/bookings' };
      return isProvider
        ? { label: 'Open the booking', path: '/provider/bookings' }
        : { label: 'See my bookings', path: '/account/bookings' };
    case NotificationType.BOOKING_CREATED:
    case NotificationType.BOOKING_CONFIRMED:
    case NotificationType.BOOKING_CANCELLED:
    case NotificationType.PAYMENT_RECEIVED:
      return isProvider
        ? { label: 'Open the booking', path: bookingId ? `/provider/bookings?id=${bookingId}` : '/provider/bookings' }
        : { label: 'See my bookings', path: '/account/bookings' };
    case NotificationType.BOOKING_COMPLETED:
      return isProvider
        ? { label: 'Open the booking', path: '/provider/bookings' }
        : { label: 'Leave a review', path: '/account/bookings' };
    case NotificationType.NEW_REVIEW:
      return { label: 'See the review', path: '/provider/reviews' };
    case NotificationType.REVIEW_RESPONSE:
      return serviceId ? { label: 'See the response', path: `/services/${serviceId}` } : undefined;
    case NotificationType.SERVICE_APPROVED:
    case NotificationType.SERVICE_REJECTED:
      return { label: 'Go to my services', path: '/provider/services' };
    case NotificationType.PROVIDER_VERIFIED:
      return { label: 'Open my dashboard', path: '/provider' };
    case NotificationType.SYSTEM_UPDATE:
      return kind?.startsWith('plan') || kind?.endsWith('_paid')
        ? { label: 'Plan & billing', path: '/provider/billing' }
        : undefined;
    default:
      return undefined;
  }
}

/** Notifications worth an email. Chat messages are not (they have their own unread badges). */
export const EMAILED_NOTIFICATION_TYPES = new Set<NotificationType>(
  Object.values(NotificationType).filter((type) => type !== NotificationType.NEW_MESSAGE),
);
