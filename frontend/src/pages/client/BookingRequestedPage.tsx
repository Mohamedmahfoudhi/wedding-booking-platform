import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Skeleton } from 'primereact/skeleton';
import { bookingsApi } from '../../api/client';
import { Booking } from '../../types';
import { formatDate, formatTND } from '../../utils/format';
import { cancellationPolicy } from '../../utils/policies';
import { EVENT_TYPE_OPTIONS } from '../../utils/bookingIntent';
import { t } from '../../i18n';

/** Shown right after a couple sends a booking request: what they asked for and what happens next. */
export default function BookingRequestedPage() {
  const { id } = useParams<{ id: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!id) return;
    bookingsApi
      .getById(id)
      .then((response) => setBooking(response.data.data.booking))
      .catch(() => setFailed(true));
  }, [id]);

  if (failed) {
    return (
      <div className="container py-6 text-center">
        <p>{t("We couldn't load this request.")}</p>
        <Link to="/account/bookings"><Button label={t('See my bookings')} /></Link>
      </div>
    );
  }
  if (!booking) {
    return (
      <div className="container py-6" style={{ maxWidth: 720 }}>
        <Skeleton height="320px" style={{ borderRadius: 14 }} />
      </div>
    );
  }

  const provider = booking.provider;
  const addons = booking.addons ?? [];
  const occasion = EVENT_TYPE_OPTIONS.find((o) => o.value === booking.eventType)?.label;

  return (
    <div className="container py-5" style={{ maxWidth: 720 }}>
      <div className="dashboard-panel requested">
        <div className="requested-head">
          <i className="pi pi-send" aria-hidden="true" />
          <div>
            <h1 className="text-2xl m-0">{t('Request sent')}</h1>
            <p className="text-color-secondary m-0 mt-1">
              {t('{{provider}} has your request. Booking #{{number}}', { provider: provider?.businessName, number: booking.bookingNumber })}
            </p>
          </div>
        </div>

        <dl className="requested-summary">
          <dt>{t('Service')}</dt>
          <dd>{booking.service?.name}</dd>
          <dt>{t('Date')}</dt>
          <dd>
            {formatDate(booking.eventDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {booking.startTime && ` · ${booking.startTime.slice(0, 5)}–${booking.endTime?.slice(0, 5) ?? ''}`}
          </dd>
          {occasion && (
            <>
              <dt>{t('Occasion')}</dt>
              <dd>{occasion}{booking.guestCount ? ` · ${t('{{count}} guests', { count: booking.guestCount })}` : ''}</dd>
            </>
          )}
          {addons.length > 0 && (
            <>
              <dt>{t('Add-ons')}</dt>
              <dd>{addons.map((a) => a.name).join(', ')}</dd>
            </>
          )}
          <dt>{t('Total')}</dt>
          <dd className="font-semibold">{formatTND(booking.total)}</dd>
        </dl>

        <h2 className="text-lg mt-4 mb-2">{t('What happens next')}</h2>
        <ol className="requested-steps">
          <li>
            <strong>{t('{{provider}} reviews your request.', { provider: provider?.businessName })}</strong> {t("You'll get a notification and an email when they confirm or decline. If they don't answer within 7 days, the request expires and the date is free for you to book elsewhere.")}
          </li>
          <li>
            <strong>{t('Agree on the deposit.')}</strong> {t("Once confirmed, pay the deposit directly to the provider. They record it and you'll see what's left to pay in My bookings.")}
          </li>
          <li>
            <strong>{t('Cancellation ({{policy}}):', { policy: cancellationPolicy(provider?.cancellationPolicy).label })}</strong>{' '}
            {cancellationPolicy(provider?.cancellationPolicy).summary}
          </li>
        </ol>

        <div className="flex flex-wrap gap-2 mt-4">
          <Link to="/account/bookings">
            <Button label={t('See my bookings')} icon="pi pi-calendar" />
          </Link>
          {provider && (
            <Link to={`/account/messages?provider=${provider.id}&service=${booking.serviceId}`}>
              <Button label={t('Message the provider')} icon="pi pi-comments" className="p-button-outlined" />
            </Link>
          )}
          {booking.service?.category?.slug && (
            <Link to={`/search?category=${booking.service.category.slug}`}>
              <Button label={t('More {{category}}', { category: booking.service.category.name })} className="p-button-text" />
            </Link>
          )}
          <Link to="/search">
            <Button label={t('Find other services')} className="p-button-text" />
          </Link>
        </div>
      </div>
    </div>
  );
}
