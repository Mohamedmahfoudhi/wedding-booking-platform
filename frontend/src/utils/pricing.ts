import { t } from '../i18n';
import { PriceType } from '../types';
import { formatTND } from './format';

export const PRICE_TYPE_OPTIONS = [
  { label: t('Fixed price'), value: PriceType.FIXED },
  { label: t('Per hour'), value: PriceType.HOURLY },
  { label: t('Per day'), value: PriceType.DAILY },
  { label: t('On quote'), value: PriceType.CUSTOM },
];

const UNIT: Partial<Record<PriceType, string>> = {
  [PriceType.HOURLY]: 'per hour',
  [PriceType.DAILY]: 'per day',
};

/** How a service's price reads on cards and the detail page ("2 500 TND / day", "On quote"). */
export function priceLabel(service: { basePrice?: number | string; priceType?: PriceType | string | null }): string {
  const price = Number(service.basePrice ?? 0);
  const type = (service.priceType as PriceType) || PriceType.FIXED;
  if (type === PriceType.CUSTOM) {
    return price > 0 ? t('From {{price}} · on quote', { price: formatTND(price) }) : t('On quote');
  }
  const unit = UNIT[type];
  return unit ? `${formatTND(price)} / ${t(unit)}` : formatTND(price);
}

/** "Up to 300 guests", "50–300 guests", or null when not set. */
export function capacityLabel(service: { capacityMin?: number | null; capacityMax?: number | null }): string | null {
  const { capacityMin: min, capacityMax: max } = service;
  if (min && max) return t('{{min}}–{{max}} guests', { min, max });
  if (max) return t('Up to {{max}} guests', { max });
  if (min) return t('From {{min}} guests', { min });
  return null;
}

/** Length of a booked slot in hours; an end at or before the start runs past midnight. Mirrors the server. */
export function bookedHours(startTime?: string | null, endTime?: string | null): number | null {
  if (!startTime || !endTime) return null;
  const toMinutes = (value: string) => {
    const [h, m] = value.split(':').map(Number);
    return h * 60 + (m || 0);
  };
  let minutes = toMinutes(endTime) - toMinutes(startTime);
  if (minutes <= 0) minutes += 24 * 60;
  return minutes / 60;
}

/** The service's own price for a slot: hourly services are charged per booked hour. Mirrors the server. */
export function servicePriceFor(
  service: { basePrice?: number | string; priceType?: PriceType | string | null },
  startTime?: string | null,
  endTime?: string | null,
): number {
  const base = Number(service.basePrice ?? 0);
  if (service.priceType !== PriceType.HOURLY) return base;
  const hours = bookedHours(startTime, endTime);
  return hours == null ? base : Math.round(base * hours * 1000) / 1000;
}
