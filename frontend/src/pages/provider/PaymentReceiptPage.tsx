import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from 'primereact/button';
import { providerBookingsApi } from '../../api/client';
import { Booking, BookingPaymentSummary, Payment } from '../../types';
import { formatDate, formatTND } from '../../utils/format';
import { paymentMethodLabel } from '../../utils/payments';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { t } from '../../i18n';

interface ReceiptData {
  payment: Payment;
  booking: Booking;
  summary: BookingPaymentSummary;
}

/** Printable receipt for one payment, opened in its own tab from the booking. */
export default function PaymentReceiptPage() {
  const { bookingId, paymentId } = useParams<{ bookingId: string; paymentId: string }>();
  const [data, setData] = useState<ReceiptData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingId || !paymentId) return;
    providerBookingsApi
      .getPaymentReceipt(bookingId, paymentId)
      .then((response) => setData(response.data.data))
      .catch((err) => setError(apiErrorMessage(err, 'Receipt not found')));
  }, [bookingId, paymentId]);

  if (error) {
    return <p className="receipt-page receipt-message">{error}</p>;
  }
  if (!data) {
    return <p className="receipt-page receipt-message">{t('Loading receipt…')}</p>;
  }

  const { payment, booking, summary } = data;
  const provider = booking.provider;
  const clientName =
    (booking.client
      ? `${booking.client.firstName ?? ''} ${booking.client.lastName ?? ''}`.trim()
      : booking.clientName?.trim()) || t('Client');
  const clientContact = booking.client?.phone || booking.clientPhone || booking.client?.email || booking.clientEmail;
  // Short, human-readable receipt number derived from the payment id.
  const receiptNumber = `R-${payment.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

  return (
    <div className="receipt-page">
      <div className="receipt-actions">
        <Button label={t('Print')} icon="pi pi-print" onClick={() => window.print()} />
      </div>

      <article className="receipt" aria-label={t('Payment receipt')}>
        <header className="receipt-header">
          <div>
            <h1 className="receipt-business">{provider?.businessName}</h1>
            {provider?.address && <p>{provider.address}</p>}
            {(provider?.city || provider?.governorate) && (
              <p>{[provider.city, provider.governorate].filter(Boolean).join(', ')}</p>
            )}
            {provider?.phone && <p>{provider.phone}</p>}
            {provider?.email && <p>{provider.email}</p>}
          </div>
          <div className="receipt-meta">
            <h2>{t('Payment receipt')}</h2>
            <p>{t('No.')} {receiptNumber}</p>
            <p>{t('Date:')} {formatDate(payment.paidAt ?? payment.createdAt)}</p>
          </div>
        </header>

        <section className="receipt-section">
          <p>
            {t('Received from')} <strong>{clientName}</strong>
            {clientContact && ` (${clientContact})`}
          </p>
          <p className="receipt-amount">{formatTND(payment.amount)}</p>
          <p>
            {t('Method:')} {paymentMethodLabel(payment.method)}
            {payment.reference && ` · ${t('Ref.')} ${payment.reference}`}
          </p>
          {payment.note && <p>{t('Note:')} {payment.note}</p>}
        </section>

        <section className="receipt-section">
          <table className="receipt-table">
            <tbody>
              <tr>
                <th scope="row">{t('Booking')}</th>
                <td>#{booking.bookingNumber}</td>
              </tr>
              <tr>
                <th scope="row">{t('Service')}</th>
                <td>{booking.service?.name}</td>
              </tr>
              <tr>
                <th scope="row">{t('Event date')}</th>
                <td>{formatDate(booking.eventDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</td>
              </tr>
              <tr>
                <th scope="row">{t('Booking total')}</th>
                <td>{formatTND(summary.total)}</td>
              </tr>
              <tr>
                <th scope="row">{t('Paid to date')}</th>
                <td>{formatTND(summary.amountPaid)}</td>
              </tr>
              <tr className="receipt-balance">
                <th scope="row">{t('Balance due')}</th>
                <td>{summary.balanceDue > 0 ? formatTND(summary.balanceDue) : t('Paid in full')}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <footer className="receipt-footer">
          <p>{t('Signature')}</p>
        </footer>
      </article>
    </div>
  );
}
