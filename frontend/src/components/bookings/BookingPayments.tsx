import { useCallback, useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { InputNumber } from 'primereact/inputnumber';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { InputText } from 'primereact/inputtext';
import { ProgressBar } from 'primereact/progressbar';
import { confirmDialog } from 'primereact/confirmdialog';
import { providerBookingsApi } from '../../api/client';
import { BookingPaymentSummary, BookingStatus, Payment, RecordPaymentInput } from '../../types';
import { formatDate, formatTND, toLocalDateString } from '../../utils/format';
import { OFFLINE_METHOD_OPTIONS, paymentMethodLabel } from '../../utils/payments';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { t } from '../../i18n';

type Notify = (severity: 'success' | 'error', summary: string, detail?: string) => void;

interface FormState {
  amount: number | null;
  method: RecordPaymentInput['method'];
  paidAt: Date;
  reference: string;
  note: string;
}

/** Amount to suggest: what's left of the deposit if it isn't covered yet, else the balance. */
function suggestedAmount(summary: BookingPaymentSummary): number {
  const depositLeft =
    summary.depositAmount && !summary.depositPaid
      ? summary.depositAmount - summary.amountPaid
      : 0;
  return Math.round((depositLeft > 0 ? depositLeft : summary.balanceDue) * 1000) / 1000;
}

/**
 * Payments recorded on a booking (provider view): balance, history, and a
 * form to record money received offline.
 */
export default function BookingPayments({
  bookingId,
  bookingStatus,
  notify,
  onChange,
}: {
  bookingId: string;
  bookingStatus: string;
  notify: Notify;
  onChange?: (summary: BookingPaymentSummary) => void;
}) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [summary, setSummary] = useState<BookingPaymentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await providerBookingsApi.getPayments(bookingId);
      setPayments(response.data.data?.payments || []);
      setSummary(response.data.data?.summary ?? null);
    } catch (error) {
      notify('error', t('Error'), apiErrorMessage(error, 'Failed to load payments'));
    } finally {
      setLoading(false);
    }
  }, [bookingId, notify]);

  useEffect(() => {
    setForm(null);
    load();
  }, [load]);

  const applySummary = (next: BookingPaymentSummary) => {
    setSummary(next);
    onChange?.(next);
  };

  const openForm = () => {
    if (!summary) return;
    setForm({
      amount: suggestedAmount(summary),
      method: 'cash',
      paidAt: new Date(),
      reference: '',
      note: '',
    });
  };

  const save = async () => {
    if (!form || !form.amount || form.amount <= 0) {
      notify('error', t('Amount required'), t('Enter the amount received'));
      return;
    }
    setSaving(true);
    try {
      const response = await providerBookingsApi.recordPayment(bookingId, {
        amount: form.amount,
        method: form.method,
        paidAt: toLocalDateString(form.paidAt),
        reference: form.reference.trim() || undefined,
        note: form.note.trim() || undefined,
      });
      notify('success', t('Payment recorded'), t('{{amount}} added', { amount: formatTND(form.amount) }));
      setForm(null);
      applySummary(response.data.data.summary);
      load();
    } catch (error) {
      notify('error', t('Could not record payment'), apiErrorMessage(error, 'Failed to record payment'));
    } finally {
      setSaving(false);
    }
  };

  const remove = (payment: Payment) =>
    confirmDialog({
      header: t('Remove payment'),
      message: t('Remove the {{method}} payment of {{amount}}? Use this only for an entry recorded by mistake.', {
        method: paymentMethodLabel(payment.method).toLowerCase(),
        amount: formatTND(payment.amount),
      }),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        try {
          const response = await providerBookingsApi.removePayment(bookingId, payment.id);
          notify('success', t('Payment removed'));
          applySummary(response.data.data.summary);
          load();
        } catch (error) {
          notify('error', t('Error'), apiErrorMessage(error, 'Failed to remove payment'));
        }
      },
    });

  if (loading && !summary) {
    return <p className="text-color-secondary text-sm m-0">{t('Loading payments…')}</p>;
  }
  if (!summary) return null;

  const percent = summary.total > 0 ? Math.min(100, (summary.amountPaid / summary.total) * 100) : 0;
  const canRecord = bookingStatus !== BookingStatus.CANCELLED && summary.balanceDue > 0;
  const depositLeft =
    summary.depositAmount && !summary.depositPaid ? summary.depositAmount - summary.amountPaid : 0;

  return (
    <div className="booking-payments">
      <div className="booking-payments-totals">
        <div>
          <span className="booking-payments-label">{t('Paid')}</span>
          <strong>{formatTND(summary.amountPaid)}</strong>
        </div>
        <div>
          <span className="booking-payments-label">{t('Balance due')}</span>
          {bookingStatus === BookingStatus.CANCELLED ? (
            // A cancelled booking owes nothing more; keep any payments listed for refunds.
            <strong className="text-color-secondary">{t('Not due')}</strong>
          ) : (
            <strong className={summary.balanceDue > 0 ? 'text-orange-600' : 'text-green-600'}>
              {summary.fullyPaid ? t('Paid in full') : formatTND(summary.balanceDue)}
            </strong>
          )}
        </div>
        <div>
          <span className="booking-payments-label">{t('Total')}</span>
          <strong>{formatTND(summary.total)}</strong>
        </div>
      </div>
      <ProgressBar
        value={percent}
        showValue={false}
        style={{ height: 6 }}
        aria-label={t('{{percent}}% paid', { percent: Math.round(percent) })}
      />
      {depositLeft > 0 && bookingStatus !== BookingStatus.CANCELLED && (
        <p className="booking-payments-hint">
          <i className="pi pi-info-circle" aria-hidden="true" /> {t('Deposit of {{deposit}} not yet covered ({{left}} to go).', {
            deposit: formatTND(summary.depositAmount),
            left: formatTND(depositLeft),
          })}
        </p>
      )}

      {payments.length > 0 && (
        <ul className="booking-payments-list">
          {payments.map((payment) => {
            const offline = payment.method !== 'online' && !payment.stripePaymentId;
            return (
              <li key={payment.id} className="booking-payments-item">
                <div className="booking-payments-item-main">
                  <span className="font-medium">{formatTND(payment.amount)}</span>
                  <span className="text-color-secondary text-sm">
                    {paymentMethodLabel(payment.method)} · {formatDate(payment.paidAt ?? payment.createdAt)}
                    {payment.reference && ` · ${payment.reference}`}
                    {payment.status !== 'succeeded' && ` · ${payment.status}`}
                  </span>
                  {payment.note && <span className="text-color-secondary text-xs">{payment.note}</span>}
                </div>
                <div className="flex gap-1">
                  <a
                    href={`/provider/receipts/${bookingId}/${payment.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-button p-button-text p-button-rounded p-button-icon-only"
                    aria-label={t('Print receipt')}
                    title={t('Print receipt')}
                  >
                    <i className="pi pi-print" aria-hidden="true" />
                  </a>
                  {offline && (
                    <Button
                      icon="pi pi-trash"
                      className="p-button-text p-button-rounded p-button-danger"
                      aria-label={t('Remove payment')}
                      tooltip={t('Remove (recorded by mistake)')}
                      tooltipOptions={{ position: 'left' }}
                      onClick={() => remove(payment)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {form ? (
        <div className="booking-payments-form">
          <div className="grid formgrid m-0">
            <div className="col-12 sm:col-6 field">
              <label htmlFor="pay-amount" className="services-form-label">{t('Amount (TND) *')}</label>
              <InputNumber
                inputId="pay-amount"
                value={form.amount}
                onValueChange={(e) => setForm((f) => (f ? { ...f, amount: e.value ?? null } : f))}
                min={0}
                max={summary.balanceDue}
                maxFractionDigits={3}
                mode="decimal"
                className="w-full"
                autoFocus
              />
            </div>
            <div className="col-12 sm:col-6 field">
              <label htmlFor="pay-method" className="services-form-label">{t('Method *')}</label>
              <Dropdown
                inputId="pay-method"
                value={form.method}
                options={OFFLINE_METHOD_OPTIONS}
                onChange={(e) => setForm((f) => (f ? { ...f, method: e.value } : f))}
                className="w-full"
              />
            </div>
            <div className="col-12 sm:col-6 field">
              <label htmlFor="pay-date" className="services-form-label">{t('Received on')}</label>
              <Calendar
                inputId="pay-date"
                value={form.paidAt}
                onChange={(e) => setForm((f) => (f ? { ...f, paidAt: (e.value as Date) ?? new Date() } : f))}
                dateFormat="dd/mm/yy"
                maxDate={new Date()}
                showIcon
                className="w-full"
              />
            </div>
            <div className="col-12 sm:col-6 field">
              <label htmlFor="pay-ref" className="services-form-label">{t('Reference')}</label>
              <InputText
                id="pay-ref"
                value={form.reference}
                onChange={(e) => setForm((f) => (f ? { ...f, reference: e.target.value } : f))}
                placeholder={form.method === 'cheque' ? t('Cheque number') : form.method === 'bank_transfer' ? t('Transfer reference') : t('Receipt number')}
                className="w-full"
                maxLength={100}
              />
            </div>
            <div className="col-12 field">
              <label htmlFor="pay-note" className="services-form-label">{t('Note')}</label>
              <InputText
                id="pay-note"
                value={form.note}
                onChange={(e) => setForm((f) => (f ? { ...f, note: e.target.value } : f))}
                className="w-full"
                maxLength={500}
              />
            </div>
          </div>
          <div className="flex justify-content-end gap-2">
            <Button label={t('Cancel')} className="p-button-text" onClick={() => setForm(null)} />
            <Button label={t('Save payment')} icon="pi pi-check" onClick={save} loading={saving} />
          </div>
        </div>
      ) : (
        canRecord && (
          <Button
            label={t('Record a payment')}
            icon="pi pi-plus"
            className="p-button-outlined p-button-sm align-self-start"
            onClick={openForm}
          />
        )
      )}
    </div>
  );
}
