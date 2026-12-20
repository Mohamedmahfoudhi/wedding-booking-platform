import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { TabView, TabPanel } from 'primereact/tabview';
import { Dialog } from 'primereact/dialog';
import { Toast } from 'primereact/toast';
import { Skeleton } from 'primereact/skeleton';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { Rating } from 'primereact/rating';
import { InputTextarea } from 'primereact/inputtextarea';
import { bookingsApi, reviewsApi } from '../../api/client';
import { Booking, BookingStatus } from '../../types';
import { formatDate as formatCalendarDate, formatTND, parseLocalDate } from '../../utils/format';
import { balanceDue } from '../../utils/payments';
import { cancellationPolicy } from '../../utils/policies';
import { downloadEventFile } from '../../utils/calendarFile';
import {
  apiErrorMessage,
  bookingStatusLabel,
  bookingStatusSeverity,
} from '../../utils/bookingStatus';
import { t } from '../../i18n';

// The API caps a page at 100; plenty for one couple's bookings.
const MAX_BOOKINGS = 100;

const isUpcoming = (b: Booking) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return b.status === BookingStatus.CONFIRMED && parseLocalDate(b.eventDate) >= today;
};

export default function ClientBookings() {
  const toast = useRef<Toast>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<Booking | null>(null);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    loadBookings();
  }, []);

  const loadBookings = async () => {
    try {
      const response = await bookingsApi.getMyBookings(1, MAX_BOOKINGS);
      setBookings(response.data.data?.bookings || []);
    } catch (error) {
      console.error('Failed to load bookings', error);
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: t('Failed to load bookings'),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCancelBooking = (booking: Booking) => {
    const confirmed = booking.status === BookingStatus.CONFIRMED;
    const policy = cancellationPolicy(booking.provider?.cancellationPolicy);
    confirmDialog({
      message: confirmed
        ? t('Cancellation policy of {{provider}} ({{policy}}): {{summary}} Cancel this booking?', { provider: booking.provider?.businessName ?? t('Provider'), policy: policy.label, summary: policy.summary })
        : t('Cancel this request? The provider will be told.'),
      header: confirmed ? t('Cancel booking') : t('Cancel request'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        try {
          await bookingsApi.cancel(booking.id);
          toast.current?.show({
            severity: 'success',
            summary: t('Booking Cancelled'),
            detail: t('Your booking has been cancelled'),
          });
          loadBookings();
        } catch (error) {
          toast.current?.show({
            severity: 'error',
            summary: t('Error'),
            detail: apiErrorMessage(error, 'Failed to cancel booking'),
          });
        }
      },
    });
  };

  const openReview = (booking: Booking) => {
    setReviewRating(0);
    setReviewComment('');
    setReviewTarget(booking);
  };

  const submitReview = async () => {
    if (!reviewTarget || reviewRating === 0) return;
    setSubmittingReview(true);
    try {
      await reviewsApi.create(reviewTarget.id, {
        rating: reviewRating,
        comment: reviewComment.trim() || undefined,
      });
      toast.current?.show({
        severity: 'success',
        summary: t('Thank you!'),
        detail: t('Your review is published.'),
      });
      setReviewTarget(null);
      loadBookings();
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: apiErrorMessage(error, 'Failed to publish your review'),
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const statusTemplate = (rowData: Booking) => (
    <div className="flex align-items-center gap-2 flex-wrap">
      <Tag value={bookingStatusLabel(rowData.status)} severity={bookingStatusSeverity(rowData.status)} />
      {rowData.review && (
        <span className="text-xs text-color-secondary">
          <i className="pi pi-star-fill text-yellow-500 mr-1" />
          {t('Reviewed')}
        </span>
      )}
    </div>
  );

  const dateTemplate = (rowData: Booking) => (
    <span>{formatCalendarDate(rowData.eventDate)}</span>
  );

  const serviceTemplate = (rowData: Booking) => (
    <div className="booking-service-cell">
      <div
        className="booking-service-thumb"
        style={{
          backgroundImage: rowData.service?.images?.[0]?.url
            ? `url(${rowData.service.images[0].url})`
            : undefined,
        }}
      />
      <div className="booking-service-info">
        <Link to={`/services/${rowData.service?.id}`} className="booking-service-name">
          {rowData.service?.name}
        </Link>
        {rowData.service?.provider?.businessName && (
          <span className="booking-service-meta">
            {t('by {{name}}', { name: rowData.service.provider.businessName })}
          </span>
        )}
      </div>
    </div>
  );

  const totalTemplate = (rowData: Booking) => {
    const due = balanceDue(rowData.total, rowData.amountPaid);
    const showDue =
      [BookingStatus.CONFIRMED, BookingStatus.COMPLETED].includes(rowData.status) && Number(rowData.amountPaid ?? 0) > 0;
    return (
      <div className="flex flex-column">
        <span className="font-semibold">{formatTND(rowData.total)}</span>
        {showDue && (
          <span className={`text-xs ${due > 0 ? 'text-orange-600' : 'text-green-600'}`}>
            {due > 0 ? t('{{amount}} left to pay', { amount: formatTND(due) }) : t('Paid in full')}
          </span>
        )}
      </div>
    );
  };

  const addToCalendar = (booking: Booking) =>
    downloadEventFile({
      uid: booking.id,
      title: `${booking.service?.name ?? t('Booking')} — ${booking.provider?.businessName ?? 'WeddingBook'}`,
      date: booking.eventDate,
      startTime: booking.startTime,
      endTime: booking.endTime,
      location: booking.service?.location ?? booking.provider?.city ?? null,
      description: t('Booking {{number}}', { number: booking.bookingNumber }),
    });

  const actionsTemplate = (rowData: Booking) => (
    <div className="flex gap-1 flex-wrap justify-content-end">
      <Button
        icon="pi pi-eye"
        className="p-button-rounded p-button-text"
        tooltip={t('View details')}
        tooltipOptions={{ position: 'top' }}
        aria-label={t('View details')}
        onClick={() => {
          setSelectedBooking(rowData);
          setDetailsVisible(true);
        }}
      />
      {[BookingStatus.PENDING, BookingStatus.CONFIRMED].includes(rowData.status) && rowData.provider?.id && (
        <Link to={`/account/messages?provider=${rowData.provider.id}&service=${rowData.serviceId}`}>
          <Button
            icon="pi pi-comments"
            className="p-button-rounded p-button-text"
            tooltip={t('Message the provider')}
            tooltipOptions={{ position: 'top' }}
            aria-label={t('Message the provider')}
          />
        </Link>
      )}
      {rowData.status === BookingStatus.CONFIRMED && (
        <Button
          icon="pi pi-calendar-plus"
          className="p-button-rounded p-button-text"
          tooltip={t('Add to my calendar')}
          tooltipOptions={{ position: 'top' }}
          aria-label={t('Add to my calendar')}
          onClick={() => addToCalendar(rowData)}
        />
      )}
      {rowData.status === BookingStatus.COMPLETED && !rowData.review && (
        <Button
          label={t('Review')}
          icon="pi pi-star"
          className="p-button-sm p-button-outlined"
          onClick={() => openReview(rowData)}
        />
      )}
      {[BookingStatus.PENDING, BookingStatus.CONFIRMED].includes(rowData.status) && (
        <Button
          icon="pi pi-times"
          className="p-button-rounded p-button-text p-button-danger"
          tooltip={rowData.status === BookingStatus.PENDING ? t('Cancel request') : t('Cancel booking')}
          tooltipOptions={{ position: 'top' }}
          aria-label={rowData.status === BookingStatus.PENDING ? t('Cancel request') : t('Cancel booking')}
          onClick={() => handleCancelBooking(rowData)}
        />
      )}
    </div>
  );

  const filterBookings = (status: string | null) =>
    status === null ? bookings : bookings.filter((b) => b.status === status);

  const counts = {
    all: bookings.length,
    upcoming: bookings.filter(isUpcoming).length,
    pending: bookings.filter((b) => b.status === BookingStatus.PENDING).length,
    completed: bookings.filter((b) => b.status === BookingStatus.COMPLETED).length,
  };

  if (loading) {
    return (
      <div className="surface-ground min-h-screen">
        <div className="dashboard-hero dashboard-hero--compact">
          <div className="container">
            <Skeleton width="140px" height="1rem" className="mb-2" />
            <Skeleton width="220px" height="1.875rem" />
          </div>
        </div>
        <div className="container py-4 dashboard-content">
          <div className="dashboard-panel">
            <Skeleton height="320px" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="surface-ground min-h-screen">
      <Toast ref={toast} />
      <ConfirmDialog />

      <div className="dashboard-hero dashboard-hero--compact">
        <div className="container">
          <p className="dashboard-hero-greeting">{t('Account')}</p>
          <h1 className="dashboard-hero-title">{t('My Bookings')}</h1>
          <div className="dashboard-hero-row">
            <span className="dashboard-hero-chip">
              <i className="pi pi-calendar" />
              {t('{{count}} total', { count: counts.all })}
            </span>
            <span className="dashboard-hero-chip">
              <i className="pi pi-check-circle" />
              {t('{{count}} upcoming', { count: counts.upcoming })}
            </span>
            <span className="dashboard-hero-chip">
              <i className="pi pi-clock" />
              {t('{{count}} pending', { count: counts.pending })}
            </span>
          </div>
        </div>
      </div>

      <div className="container py-4 dashboard-content">
        <div className="dashboard-panel">
          <TabView>
            <TabPanel header={t('All ({{count}})', { count: counts.all })}>
              <BookingTable
                bookings={filterBookings(null)}
                serviceTemplate={serviceTemplate}
                dateTemplate={dateTemplate}
                statusTemplate={statusTemplate}
                totalTemplate={totalTemplate}
                actionsTemplate={actionsTemplate}
              />
            </TabPanel>
            <TabPanel header={t('Upcoming ({{count}})', { count: counts.upcoming })}>
              <BookingTable
                bookings={bookings.filter(isUpcoming)}
                serviceTemplate={serviceTemplate}
                dateTemplate={dateTemplate}
                statusTemplate={statusTemplate}
                totalTemplate={totalTemplate}
                actionsTemplate={actionsTemplate}
              />
            </TabPanel>
            <TabPanel header={t('Pending ({{count}})', { count: counts.pending })}>
              <BookingTable
                bookings={filterBookings(BookingStatus.PENDING)}
                serviceTemplate={serviceTemplate}
                dateTemplate={dateTemplate}
                statusTemplate={statusTemplate}
                totalTemplate={totalTemplate}
                actionsTemplate={actionsTemplate}
              />
            </TabPanel>
            <TabPanel header={t('Completed ({{count}})', { count: counts.completed })}>
              <BookingTable
                bookings={filterBookings(BookingStatus.COMPLETED)}
                serviceTemplate={serviceTemplate}
                dateTemplate={dateTemplate}
                statusTemplate={statusTemplate}
                totalTemplate={totalTemplate}
                actionsTemplate={actionsTemplate}
              />
            </TabPanel>
          </TabView>
        </div>
      </div>

      <Dialog
        header={t('Booking details')}
        visible={detailsVisible}
        onHide={() => setDetailsVisible(false)}
        style={{ width: '560px' }}
        className="booking-dialog"
      >
        {selectedBooking && <BookingDetailsBody booking={selectedBooking} />}
      </Dialog>

      <Dialog
        header={t('Review your experience')}
        visible={reviewTarget !== null}
        onHide={() => setReviewTarget(null)}
        style={{ width: '480px' }}
        breakpoints={{ '520px': '95vw' }}
        footer={
          <div className="flex justify-content-end gap-2">
            <Button label={t('Later')} className="p-button-text" onClick={() => setReviewTarget(null)} />
            <Button
              label={t('Publish review')}
              icon="pi pi-send"
              onClick={submitReview}
              loading={submittingReview}
              disabled={reviewRating === 0}
            />
          </div>
        }
      >
        {reviewTarget && (
          <div className="flex flex-column gap-3">
            <p className="m-0 text-color-secondary">
              {reviewTarget.service?.provider?.businessName
                ? t('How was {{service}} by {{provider}}? Your review helps other couples choose.', {
                    service: reviewTarget.service?.name,
                    provider: reviewTarget.service.provider.businessName,
                  })
                : t('How was {{service}}? Your review helps other couples choose.', {
                    service: reviewTarget.service?.name,
                  })}
            </p>
            <div>
              <span id="review-rating-label" className="block font-medium mb-2">
                {t('Your rating *')}
              </span>
              <Rating
                value={reviewRating}
                onChange={(e) => setReviewRating(e.value ?? 0)}
                cancel={false}
                aria-labelledby="review-rating-label"
              />
            </div>
            <div>
              <label htmlFor="review-comment" className="block font-medium mb-2">
                {t('Comment (optional)')}
              </label>
              <InputTextarea
                id="review-comment"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                rows={4}
                className="w-full"
                placeholder={t('What went well? What could be better?')}
              />
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function BookingDetailsBody({ booking }: { booking: Booking }) {
  const formatDate = (iso?: string) => (iso ? formatCalendarDate(iso) : '—');

  const formatTime = (t?: string) => {
    if (!t) return null;
    const [h, m] = t.split(':');
    return `${h.padStart(2, '0')}:${(m ?? '00').padStart(2, '0')}`;
  };

  const timeRange =
    booking.startTime && booking.endTime
      ? `${formatTime(booking.startTime)} – ${formatTime(booking.endTime)}`
      : booking.startTime
        ? formatTime(booking.startTime)
        : null;

  const subtotal = Number(booking.subtotal ?? 0);
  const addons =
    booking.addons && booking.addons.length > 0
      ? booking.addons
      : booking.package
        ? [{ id: booking.package.id, name: booking.package.name, price: Number(booking.package.price) }]
        : [];
  const discount = Number(booking.discount ?? 0);
  const total = Number(booking.total ?? 0);
  const deposit = Number(booking.depositAmount ?? 0);
  const amountPaid = Number(booking.amountPaid ?? 0);
  const due = balanceDue(total, amountPaid);

  let paymentClass = 'booking-dialog-payment--unpaid';
  let paymentIcon = 'pi pi-clock';
  let paymentLabel = t('Awaiting payment');
  if (booking.status === 'cancelled') {
    paymentClass = 'booking-dialog-payment--cancelled';
    paymentIcon = 'pi pi-ban';
    paymentLabel = t('Booking cancelled');
  } else if (booking.fullyPaid) {
    paymentClass = 'booking-dialog-payment--paid';
    paymentIcon = 'pi pi-check-circle';
    paymentLabel = t('Paid in full');
  } else if (amountPaid > 0) {
    paymentClass = 'booking-dialog-payment--deposit';
    paymentIcon = 'pi pi-wallet';
    paymentLabel = t('{{paid}} paid · {{due}} left to pay', { paid: formatTND(amountPaid), due: formatTND(due) });
  }

  return (
    <div>
      <div className="booking-dialog-hero">
        <div
          className="booking-dialog-hero-thumb"
          style={{
            backgroundImage: booking.service?.images?.[0]?.url
              ? `url(${booking.service.images[0].url})`
              : undefined,
          }}
        />
        <div className="booking-dialog-hero-info">
          {booking.bookingNumber && (
            <span className="booking-dialog-hero-number">#{booking.bookingNumber}</span>
          )}
          <h3 className="booking-dialog-hero-title">{booking.service?.name}</h3>
          <p className="booking-dialog-hero-sub">
            {t('by {{name}}', { name: booking.service?.provider?.businessName ?? booking.provider?.businessName ?? t('Provider') })}
          </p>
        </div>
        <div className="booking-dialog-status">
          <Tag value={bookingStatusLabel(booking.status)} severity={bookingStatusSeverity(booking.status)} />
        </div>
      </div>

      <div className="booking-dialog-body">
        <div className={`booking-dialog-payment ${paymentClass}`}>
          <i className={paymentIcon} />
          <span>{paymentLabel}</span>
        </div>

        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-calendar" /> {t('Event')}
          </p>
          <div className="booking-dialog-info-grid">
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-calendar" /></div>
              <div>
                <span className="booking-dialog-info-label">{t('Event date')}</span>
                <p className="booking-dialog-info-value">{formatDate(booking.eventDate)}</p>
              </div>
            </div>
            {timeRange && (
              <div className="booking-dialog-info">
                <div className="booking-dialog-info-icon"><i className="pi pi-clock" /></div>
                <div>
                  <span className="booking-dialog-info-label">{t('Time')}</span>
                  <p className="booking-dialog-info-value">{timeRange}</p>
                </div>
              </div>
            )}
            {typeof booking.guestCount === 'number' && (
              <div className="booking-dialog-info">
                <div className="booking-dialog-info-icon"><i className="pi pi-users" /></div>
                <div>
                  <span className="booking-dialog-info-label">{t('Guests')}</span>
                  <p className="booking-dialog-info-value">{booking.guestCount}</p>
                </div>
              </div>
            )}
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-tag" /></div>
              <div>
                <span className="booking-dialog-info-label">{t('Booked on')}</span>
                <p className="booking-dialog-info-value">{formatDate(booking.createdAt)}</p>
              </div>
            </div>
          </div>
        </div>

        {addons.length > 0 && (
          <div className="booking-dialog-section">
            <p className="booking-dialog-section-title">
              <i className="pi pi-box" /> {t('Add-ons')}
            </p>
            {addons.map((addon) => (
              <div key={addon.id} className="booking-dialog-info">
                <div className="booking-dialog-info-icon"><i className="pi pi-star" /></div>
                <div style={{ flex: 1 }}>
                  <p className="booking-dialog-info-value">
                    {addon.name}
                    <span className="text-color-secondary font-normal text-sm ml-2">
                      +{formatTND(addon.price)}
                    </span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-wallet" /> {t('Payment summary')}
          </p>
          <div className="booking-dialog-price">
            <div className="booking-dialog-price-row">
              <span>{t('Subtotal')}</span>
              <span>{formatTND(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="booking-dialog-price-row booking-dialog-price-row--discount">
                <span>{t('Discount')}</span>
                <span>− {formatTND(discount)}</span>
              </div>
            )}
            {deposit > 0 && (
              <div className="booking-dialog-price-row">
                <span>{t('Deposit')} {booking.depositPaid ? '(paid)' : '(due)'}</span>
                <span>{formatTND(deposit)}</span>
              </div>
            )}
            <div className="booking-dialog-price-row booking-dialog-price-row--total">
              <span>{t('Total')}</span>
              <span>{formatTND(total)}</span>
            </div>
            {amountPaid > 0 && booking.status !== 'cancelled' && (
              <>
                <div className="booking-dialog-price-row">
                  <span>{t('Paid so far')}</span>
                  <span>{formatTND(amountPaid)}</span>
                </div>
                <div className="booking-dialog-price-row booking-dialog-price-row--total">
                  <span>{t('Left to pay')}</span>
                  <span>{due > 0 ? formatTND(due) : t('Nothing')}</span>
                </div>
              </>
            )}
          </div>
        </div>

        {booking.notes && (
          <div className="booking-dialog-alert">
            <span className="booking-dialog-alert-label">{t('Your notes')}</span>
            <p className="booking-dialog-alert-text">{booking.notes}</p>
          </div>
        )}

        {booking.status === 'cancelled' && booking.cancellationReason && (
          <div className="booking-dialog-alert booking-dialog-alert--danger">
            <span className="booking-dialog-alert-label">{t('Cancellation reason')}</span>
            <p className="booking-dialog-alert-text">{booking.cancellationReason}</p>
          </div>
        )}

        <div className="booking-dialog-actions">
          <Link to={`/services/${booking.service?.id}`}>
            <Button label={t('View service')} icon="pi pi-external-link" className="p-button-outlined" />
          </Link>
          <Link to={`/account/messages?booking=${booking.id}`}>
            <Button label={t('Contact provider')} icon="pi pi-comments" />
          </Link>
        </div>
      </div>
    </div>
  );
}

interface BookingTableProps {
  bookings: Booking[];
  serviceTemplate: (rowData: Booking) => JSX.Element;
  dateTemplate: (rowData: Booking) => JSX.Element;
  statusTemplate: (rowData: Booking) => JSX.Element;
  totalTemplate: (rowData: Booking) => JSX.Element;
  actionsTemplate: (rowData: Booking) => JSX.Element;
}

function BookingTable({
  bookings,
  serviceTemplate,
  dateTemplate,
  statusTemplate,
  totalTemplate,
  actionsTemplate,
}: BookingTableProps) {
  if (bookings.length === 0) {
    return (
      <div className="dashboard-empty">
        <div className="dashboard-empty-icon">
          <i className="pi pi-calendar" />
        </div>
        <p>{t('No bookings found in this view.')}</p>
        <Link to="/search">
          <Button label={t('Browse services')} icon="pi pi-search" />
        </Link>
      </div>
    );
  }

  return (
    <DataTable value={bookings} responsiveLayout="stack" breakpoint="767.98px" paginator rows={10}>
      <Column header={t('Service')} body={serviceTemplate} />
      <Column field="eventDate" header={t('Event Date')} body={dateTemplate} sortable />
      <Column field="status" header={t('Status')} body={statusTemplate} />
      <Column field="total" header={t('Total')} body={totalTemplate} sortable />
      <Column body={actionsTemplate} style={{ width: '200px' }} />
    </DataTable>
  );
}
