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
