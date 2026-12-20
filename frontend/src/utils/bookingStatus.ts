import { t } from '../i18n';
import { BookingStatus } from '../types';

export type StatusSeverity = 'success' | 'info' | 'warning' | 'danger' | 'secondary';

const STATUS_META: Record<BookingStatus, { label: string; severity: StatusSeverity }> = {
  [BookingStatus.PENDING]: { label: 'Pending', severity: 'warning' },
  [BookingStatus.CONFIRMED]: { label: 'Confirmed', severity: 'success' },
  [BookingStatus.IN_PROGRESS]: { label: 'In progress', severity: 'info' },
  [BookingStatus.COMPLETED]: { label: 'Completed', severity: 'info' },
  [BookingStatus.CANCELLED]: { label: 'Cancelled', severity: 'danger' },
  [BookingStatus.NO_SHOW]: { label: 'No-show', severity: 'secondary' },
};

/** Severity for a PrimeReact <Tag>, covering every booking status. */
export function bookingStatusSeverity(status: string): StatusSeverity {
  return STATUS_META[status as BookingStatus]?.severity ?? 'secondary';
}

/** Human label for a booking status ("no_show" → "No-show"). */
export function bookingStatusLabel(status: string): string {
  const label = STATUS_META[status as BookingStatus]?.label;
  return label ? t(label) : status;
}

/** Message from an API error response, or the fallback. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data;
  const message = Array.isArray(data?.message) ? data?.message.join(' • ') : data?.message;
  return message || t(fallback);
}
