import { t } from '../i18n';
import { PaymentMethod, RecordPaymentInput } from '../types';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
  card_terminal: 'Card (terminal)',
  online: 'Online',
};

export const OFFLINE_METHOD_OPTIONS: { label: string; value: RecordPaymentInput['method'] }[] = [
  { label: t(PAYMENT_METHOD_LABELS.cash), value: 'cash' },
  { label: t(PAYMENT_METHOD_LABELS.bank_transfer), value: 'bank_transfer' },
  { label: t(PAYMENT_METHOD_LABELS.cheque), value: 'cheque' },
  { label: t(PAYMENT_METHOD_LABELS.card_terminal), value: 'card_terminal' },
];

export function paymentMethodLabel(method?: string | null): string {
  const label = method && PAYMENT_METHOD_LABELS[method as PaymentMethod];
  return t(label || 'Payment');
}

/** Balance still to collect on a booking (never negative). */
export function balanceDue(total: number | string, amountPaid: number | string | undefined): number {
  return Math.max(0, Math.round((Number(total) - Number(amountPaid ?? 0)) * 1000) / 1000);
}
