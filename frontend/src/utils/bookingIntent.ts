/**
 * A couple's booking selection, kept in sessionStorage while they log in or
 * sign up, so they land back on the service with everything still filled in.
 */
import { t } from '../i18n';
export type EventType = 'wedding' | 'engagement' | 'henna' | 'other';

export const EVENT_TYPE_OPTIONS: { label: string; value: EventType }[] = [
  { label: t('Wedding'), value: 'wedding' },
  { label: t('Engagement'), value: 'engagement' },
  { label: t('Henna night'), value: 'henna' },
  { label: t('Other celebration'), value: 'other' },
];

export interface BookingIntent {
  serviceId: string;
  date: string | null;
  packages: string[];
  notes: string;
  guestCount: number | null;
  eventType: EventType;
  startTime: string;
  endTime: string;
}

const KEY = 'weddingbook.bookingIntent';
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

export function saveBookingIntent(intent: BookingIntent): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...intent, savedAt: Date.now() }));
  } catch {
    // Storage unavailable (private mode): the couple just re-selects.
  }
}

/** Returns and clears the saved selection for this service, if fresh. */
export function takeBookingIntent(serviceId: string): BookingIntent | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const intent = JSON.parse(raw) as BookingIntent & { savedAt: number };
    if (intent.serviceId !== serviceId) return null;
    sessionStorage.removeItem(KEY);
    return Date.now() - intent.savedAt > MAX_AGE_MS ? null : intent;
  } catch {
    return null;
  }
}
