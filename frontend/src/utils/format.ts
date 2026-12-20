/**
 * Shared display formatting. Prices are TND; dates are calendar dates
 * ("YYYY-MM-DD") that must never be shifted by timezone conversion.
 */

import { localeTag, numberLocaleTag, t } from '../i18n';

/** 2500 → "2 500 TND", "1550.500" → "1 550,5 TND". Accepts DB decimal strings. */
export function formatTND(amount: number | string | null | undefined): string {
  const value = Number(amount ?? 0);
  const formatter = new Intl.NumberFormat(numberLocaleTag(), { minimumFractionDigits: 0, maximumFractionDigits: 3 });
  return `${formatter.format(Number.isFinite(value) ? value : 0)} ${t('TND')}`;
}

/** The number alone ("2 500"), for layouts that show the currency separately. */
export function formatAmount(amount: number | string | null | undefined): string {
  const value = Number(amount ?? 0);
  return new Intl.NumberFormat(numberLocaleTag(), { minimumFractionDigits: 0, maximumFractionDigits: 3 }).format(
    Number.isFinite(value) ? value : 0,
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Local calendar date as "YYYY-MM-DD". Use instead of
 * `date.toISOString().slice(0, 10)`, which returns the previous day for
 * local midnight in any timezone east of UTC (Tunisia is UTC+1).
 */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parses "YYYY-MM-DD" as a local calendar date. */
export function parseLocalDate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** "2026-06-15" → "15 juin 2026". */
export function formatDate(
  value: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  if (!value) return '';
  // A bare calendar date is read as local; a full timestamp keeps its instant.
  const date =
    typeof value === 'string'
      ? value.length === 10
        ? parseLocalDate(value)
        : new Date(value)
      : value;
  return date.toLocaleDateString(localeTag(), options);
}
