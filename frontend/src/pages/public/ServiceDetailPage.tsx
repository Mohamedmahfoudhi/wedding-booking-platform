import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Rating } from 'primereact/rating';
import { Galleria } from 'primereact/galleria';
import { TabView, TabPanel } from 'primereact/tabview';
import { Calendar } from 'primereact/calendar';
import { Dialog } from 'primereact/dialog';
import { InputTextarea } from 'primereact/inputtextarea';
import { Skeleton } from 'primereact/skeleton';
import { Toast } from 'primereact/toast';
import { useAppSelector } from '../../store/hooks';
import { servicesApi, bookingsApi, favoritesApi, availabilityApi } from '../../api/client';
import { PriceType, Service, ServicePackage, Review } from '../../types';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import { bookedHours, capacityLabel, priceLabel, servicePriceFor } from '../../utils/pricing';
import { apiErrorMessage } from '../../utils/bookingStatus';
import {
  BookingIntent,
  EVENT_TYPE_OPTIONS,
  EventType,
  saveBookingIntent,
  takeBookingIntent,
} from '../../utils/bookingIntent';

const REVIEWS_PAGE_SIZE = 10;
import { reviewerName } from '../../utils/reviews';
import { cancellationPolicy } from '../../utils/policies';
import { formatTND, parseLocalDate, toLocalDateString, formatDate, formatAmount } from '../../utils/format';
import { t, tn } from '../../i18n';

export default function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useRef<Toast>(null);
  const { isAuthenticated } = useAppSelector((state) => state.auth);
  const [service, setService] = useState<Service | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  // Unavailable days per month ("YYYY-MM" -> dates), loaded as the user
  // browses the calendar.
  const [unavailableByMonth, setUnavailableByMonth] = useState<Record<string, Date[]>>({});
  const [viewDate, setViewDate] = useState<Date>(new Date());
  const requestedMonths = useRef<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [isFavorite, setIsFavorite] = useState(false);
  // Booking state
  const [bookingDialogVisible, setBookingDialogVisible] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedPackages, setSelectedPackages] = useState<string[]>([]);
  const [bookingNotes, setBookingNotes] = useState('');
  const [guestCount, setGuestCount] = useState<number | null>(null);
  const [eventType, setEventType] = useState<EventType>('wedding');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [reviewPage, setReviewPage] = useState(1);
  const [hasMoreReviews, setHasMoreReviews] = useState(false);
  const bookingPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (id) {
      loadService();
      loadReviews();
      if (isAuthenticated) {
        checkFavorite();
      }
    }
  }, [id, isAuthenticated]);

  const loadService = async () => {
    try {
      const response = await servicesApi.getById(id!);
      const svc = response.data.data?.service;
      if (!svc) {
        navigate('/404');
        return;
      }
      setService(svc);
      restoreIntent(svc);
    } catch (error) {
      console.error('Failed to load service', error);
      navigate('/404');
    } finally {
      setLoading(false);
    }
  };

  const loadReviews = async (page = 1) => {
    try {
      const response = await servicesApi.getReviews(id!, page, REVIEWS_PAGE_SIZE);
      const list: Review[] = response.data.data?.reviews || [];
      setReviews((prev) => (page === 1 ? list : [...prev, ...list]));
      setReviewPage(page);
      setHasMoreReviews(list.length === REVIEWS_PAGE_SIZE);
    } catch (error) {
      console.error('Failed to load reviews', error);
    }
  };

  const loadMonthAvailability = useCallback(
    async (month: Date) => {
      if (!id) return;
      const key = `${month.getFullYear()}-${month.getMonth() + 1}`;
      try {
        const response = await availabilityApi.getAvailableDates(
          id,
          month.getMonth() + 1,
          month.getFullYear(),
        );
        const dates: { date: string; available: boolean }[] =
          response.data.data?.dates || [];
        const unavailable = dates
          .filter((d) => !d.available)
          .map((d) => parseLocalDate(d.date));
        setUnavailableByMonth((prev) => ({ ...prev, [key]: unavailable }));
      } catch (error) {
        console.error('Failed to load availability', error);
      }
    },
    [id],
  );

  // A different service starts with an empty availability cache.
  useEffect(() => {
    setUnavailableByMonth({});
    requestedMonths.current = new Set();
  }, [id]);

  // Load the month on screen and the next one (the inline calendar can show
  // trailing days of the following month).
  useEffect(() => {
    const months = [
      new Date(viewDate.getFullYear(), viewDate.getMonth(), 1),
      new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1),
    ];
    months.forEach((m) => {
      const key = `${m.getFullYear()}-${m.getMonth() + 1}`;
      if (requestedMonths.current.has(key)) return;
      requestedMonths.current.add(key);
      loadMonthAvailability(m);
    });
  }, [viewDate, loadMonthAvailability]);

  const disabledDates = Object.values(unavailableByMonth).flat();

  const checkFavorite = async () => {
    try {
      const response = await favoritesApi.check(id!);
      setIsFavorite(response.data.data?.isFavorite ?? false);
    } catch (error) {
      console.error('Failed to check favorite status', error);
    }
  };

  const toggleFavorite = async () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
      return;
    }
    try {
      if (isFavorite) {
        await favoritesApi.remove(id!);
        setIsFavorite(false);
        toast.current?.show({ severity: 'info', summary: t('Removed from favorites') });
      } else {
        await favoritesApi.add(id!);
        setIsFavorite(true);
        toast.current?.show({ severity: 'success', summary: t('Added to favorites') });
      }
    } catch (error) {
      toast.current?.show({ severity: 'error', summary: t('Action failed') });
    }
  };

  /** The selection, saved across login so the couple doesn't start over. */
  const currentIntent = (): BookingIntent => ({
    serviceId: id!,
    date: selectedDate ? toLocalDateString(selectedDate) : null,
    packages: selectedPackages,
    notes: bookingNotes,
    guestCount,
    eventType,
    startTime,
    endTime,
  });

  const restoreIntent = (svc: Service) => {
    const intent = takeBookingIntent(svc.id);
    if (!intent) return;
    if (intent.date) setSelectedDate(parseLocalDate(intent.date));
    setSelectedPackages(intent.packages.filter((pkgId) => svc.packages?.some((p) => p.id === pkgId)));
    setBookingNotes(intent.notes);
    setGuestCount(intent.guestCount);
    setEventType(intent.eventType);
    setStartTime(intent.startTime);
    setEndTime(intent.endTime);
    if (intent.date) setBookingDialogVisible(true);
  };

  const goToLogin = () => {
    saveBookingIntent(currentIntent());
    navigate('/login', { state: { from: location, reason: 'booking' } });
  };

  const isHourly = service?.priceType === PriceType.HOURLY;

  const validateBooking = (): string | null => {
    if (!selectedDate) return t('Choose a date');
    if (service?.capacityMax && guestCount && guestCount > service.capacityMax)
      return t('This service hosts up to {{max}} guests', { max: service.capacityMax });
    if (service?.capacityMin && guestCount && guestCount < service.capacityMin)
      return t('This service requires at least {{min}} guests', { min: service.capacityMin });
    if (isHourly && (!startTime || !endTime)) return t('Choose a start and end time');
    if (startTime && endTime && endTime <= startTime) return t('The end time must be after the start time');
    return null;
  };

  const handleBooking = async () => {
    if (!isAuthenticated) {
      goToLogin();
      return;
    }
    const problem = validateBooking();
    if (problem) {
      toast.current?.show({ severity: 'warn', summary: problem });
      return;
    }

    setBookingLoading(true);
    try {
      const payload: Record<string, unknown> = {
        serviceId: id!,
        eventDate: toLocalDateString(selectedDate!),
        eventType,
      };
      if (selectedPackages.length > 0) payload.packageIds = selectedPackages;
      if (bookingNotes.trim()) payload.notes = bookingNotes.trim();
      if (guestCount) payload.guestCount = guestCount;
      if (startTime && endTime) {
        payload.startTime = startTime;
        payload.endTime = endTime;
      }
      const response = await bookingsApi.create(payload);
      setBookingDialogVisible(false);
      navigate(`/account/bookings/${response.data.data.booking.id}/requested`);
    } catch (error) {
      const errList = (error as { response?: { data?: { errors?: string[] } } })?.response?.data?.errors;
      toast.current?.show({
        severity: 'error',
        summary: t('Booking failed'),
        detail: errList?.length ? errList.join(' • ') : apiErrorMessage(error, 'Please try again'),
      });
    } finally {
      setBookingLoading(false);
    }
  };

  const contactProvider = () => {
    const params = new URLSearchParams({ provider: service!.provider!.id, service: service!.id });
    if (selectedDate) params.set('date', toLocalDateString(selectedDate));
    const target = `/account/messages?${params.toString()}`;
    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: '/account/messages', search: `?${params.toString()}` } } });
      return;
    }
    navigate(target);
  };

  const scrollToBooking = () =>
    bookingPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const calculateTotalPrice = () => {
    let total = service ? servicePriceFor(service, startTime, endTime) : 0;
    selectedPackages.forEach((pkgId) => {
      const pkg = service?.packages?.find((p) => p.id === pkgId);
      if (pkg) total += Number(pkg.price);
    });
    return total;
  };

  const itemTemplate = (item: { url: string }) => {
    return (
      <img
        src={item.url}
        alt={service ? t('{{name}}, photo', { name: service.name }) : t('Service photo')}
        style={{ width: '100%', maxHeight: '500px', objectFit: 'cover' }}
      />
    );
  };

  const thumbnailTemplate = (item: { url: string }) => {
    return (
      <img
        src={item.url}
        alt=""
        style={{ width: '80px', height: '60px', objectFit: 'cover' }}
      />
    );
  };

  if (loading) {
    return (
      <div className="service-page">
        <div className="container">
          <Skeleton height="420px" className="mb-4" style={{ borderRadius: 14 }} />
          <div className="grid">
            <div className="col-12 lg:col-8">
              <Skeleton height="240px" style={{ borderRadius: 14 }} />
            </div>
            <div className="col-12 lg:col-4">
              <Skeleton height="420px" style={{ borderRadius: 14 }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!service) {
    return (
      <div className="container py-4 text-center">
        <h2>{t('Service not found')}</h2>
        <Link to="/search">
          <Button label={t('Browse Services')} />
        </Link>
      </div>
    );
  }

  const toggleAddon = (pkgId: string) => {
    setSelectedPackages((prev) =>
      prev.includes(pkgId) ? prev.filter((id) => id !== pkgId) : [...prev, pkgId],
    );
  };

  return (
    <div className="service-page">
      <Toast ref={toast} />

      <div className="container">
        {/* Breadcrumb */}
        <nav className="service-breadcrumb">
          <Link to="/">{t('Home')}</Link>
          <i className="pi pi-chevron-right" />
          <Link to="/search">{t('Services')}</Link>
          {service.category?.name && (
            <>
              <i className="pi pi-chevron-right" />
              <Link to={`/search?category=${service.category.slug ?? ''}`}>
                {service.category.name}
              </Link>
            </>
          )}
          <i className="pi pi-chevron-right" />
          <span className="text-color">{service.name}</span>
        </nav>

        <div className="grid">
          {/* Left column */}
          <div className="col-12 lg:col-8">
            {/* Gallery */}
            <div className="service-card service-gallery">
              {service.images && service.images.length > 0 ? (
                <Galleria
                  value={service.images}
                  numVisible={5}
                  style={{ maxWidth: '100%' }}
                  item={itemTemplate}
                  thumbnail={thumbnailTemplate}
                  showThumbnails={service.images.length > 1}
                />
              ) : (
                <div className="service-gallery-empty">
                  <i className="pi pi-image" />
                </div>
              )}
            </div>

            {/* Service info card */}
            <div className="service-card service-card--pad">
              <div className="service-head">
                <div className="service-head-main">
                  {service.category?.name && (
                    <span className="service-chip">{service.category.name}</span>
                  )}
                  <h1 className="service-title">{service.name}</h1>
                  <div className="service-meta">
                    {service.location && (
                      <span className="service-meta-item">
                        <i className="pi pi-map-marker" />
                        {service.location}
                      </span>
                    )}
                    {(service.reviewCount || 0) > 0 ? (
                      <span className="service-meta-item">
                        <Rating value={Number(service.avgRating) || 0} readOnly cancel={false} />
                        <span>({tn('{{count}} review', '{{count}} reviews', service.reviewCount || 0)})</span>
                      </span>
                    ) : (
                      // Five empty stars would read as a bad rating; say it's new instead.
                      <span className="service-meta-item">
                        <i className="pi pi-bolt" aria-hidden="true" />
                        {t('New on WeddingBook')}
                      </span>
                    )}
                  </div>
                </div>
                <Button
                  icon={isFavorite ? 'pi pi-heart-fill' : 'pi pi-heart'}
                  className={`service-fav-btn p-button-rounded ${isFavorite ? 'p-button-danger' : 'p-button-outlined'}`}
                  tooltip={isFavorite ? t('Remove from favorites') : t('Add to favorites')}
                  tooltipOptions={{ position: 'left' }}
                  onClick={toggleFavorite}
        aria-label={isFavorite ? t('Remove from favorites') : t('Add to favorites')}
      />
              </div>

              <TabView className="service-detail-tabs">
                <TabPanel header={t('Description')}>
                  <div className="service-section">
                    {service.description ? (
                      <p>{service.description}</p>
                    ) : (
                      <div className="service-empty">
                        <i className="pi pi-align-left" />
                        <p>{t('No description provided.')}</p>
                      </div>
                    )}
                  </div>
                </TabPanel>

                <TabPanel header={t('Packages ({{count}})', { count: service.packages?.length ?? 0 })}>
                  {service.packages && service.packages.length > 0 ? (
                    <div className="service-package-grid">
                      {service.packages.map((pkg: ServicePackage) => (
                        <div key={pkg.id} className="service-package">
                          <h4 className="service-package-name">{pkg.name}</h4>
                          {pkg.description && (
                            <p className="service-package-desc">{pkg.description}</p>
                          )}
                          <p className="service-package-price">
                            +{formatTND(pkg.price)}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="service-empty">
                      <i className="pi pi-box" />
                      <p>{t('No additional packages available.')}</p>
                    </div>
                  )}
                </TabPanel>

                <TabPanel header={t('Reviews ({{count}})', { count: service.reviewCount || reviews.length })}>
                  {reviews.length > 0 ? (
                    <div>
                      {reviews.map((review) => (
                        <div key={review.id} className="service-review">
                          <div className="service-review-head">
                            <div className="service-review-user">
                              <div className="service-review-avatar">
                                {review.client?.firstName?.charAt(0) || 'U'}
                              </div>
                              <div>
                                <div className="service-review-name">
                                  {reviewerName(review.client)}
                                  <span className="review-verified" title={t('Written after a booking completed on WeddingBook')}>
                                    <i className="pi pi-verified" aria-hidden="true" /> {t('Verified booking')}
                                  </span>
                                </div>
                                <span className="service-review-date">
                                  {formatDate(review.createdAt)}
                                </span>
                              </div>
                            </div>
                            <Rating value={review.rating} readOnly cancel={false} />
                          </div>
                          {review.comment && (
                            <p className="service-review-comment">{review.comment}</p>
                          )}
                          {review.providerResponse && (
                            <div className="service-review-response">
                              <span className="service-review-response-label">
                                {t('Provider response')}
                              </span>
                              <p>{review.providerResponse}</p>
                            </div>
                          )}
                        </div>
                      ))}
                      {hasMoreReviews && (
                        <Button
                          label={t('Load more reviews')}
                          className="p-button-text w-full"
                          onClick={() => loadReviews(reviewPage + 1)}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="service-empty">
                      <i className="pi pi-comment" />
                      <p>{t('No reviews yet.')}</p>
                    </div>
                  )}
                </TabPanel>
              </TabView>
            </div>
          </div>

          {/* Right column - booking sidebar */}
          <div className="col-12 lg:col-4">
            <div className="service-booking" ref={bookingPanelRef} id="booking-panel">
              <div className="service-booking-price">
                <span className="service-booking-price-label">
                  {service.priceType === PriceType.CUSTOM ? t('Price') : t('Starting from')}
                </span>
                <p className="service-booking-price-value">{priceLabel(service)}</p>
                {capacityLabel(service) && (
                  <span className="service-booking-capacity">
                    <i className="pi pi-users" aria-hidden="true" /> {capacityLabel(service)}
                  </span>
                )}
              </div>

              <div className="service-booking-section">
                <label htmlFor="select-a-date" className="service-booking-label">{t('Select a date')}</label>
                <Calendar inputId="select-a-date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate((e.value as Date) ?? null)}
                  inline
                  minDate={new Date()}
                  viewDate={viewDate}
                  onViewDateChange={(e) => setViewDate(e.value as Date)}
                  disabledDates={disabledDates}
                  className="service-booking-calendar w-full"
                />
              </div>

              {service.packages && service.packages.length > 0 && (
                <div className="service-booking-section" role="group" aria-labelledby="addons-label">
                  <span id="addons-label" className="service-booking-label">{t('Add-ons')}</span>
                  {service.packages.map((pkg: ServicePackage) => {
                    const active = selectedPackages.includes(pkg.id);
                    return (
                      <div
                        key={pkg.id}
                        className={`service-addon ${active ? 'service-addon--active' : ''}`}
                        onClick={() => toggleAddon(pkg.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleAddon(pkg.id);
                          }
                        }}
                        role="checkbox"
                        aria-checked={active}
                        tabIndex={0}
                      >
                        <i
                          className={active ? 'pi pi-check-square text-primary' : 'pi pi-stop'}
                          style={{ fontSize: '1.1rem' }}
                        />
                        <span className="service-addon-name">{pkg.name}</span>
                        <span className="service-addon-price">
                          +{formatAmount(pkg.price)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="service-booking-total">
                <span className="service-booking-total-label">{t('Total')}</span>
                <span className="service-booking-total-value">
                  {formatTND(calculateTotalPrice())}
                </span>
              </div>

              <Button
                label={selectedDate ? t('Request this date') : t('Choose a date to continue')}
                icon="pi pi-calendar-plus"
                className="w-full mb-2"
                onClick={() => setBookingDialogVisible(true)}
                disabled={!selectedDate}
              />
              <p className="service-booking-reassure">
                <i className="pi pi-shield" aria-hidden="true" /> {t('No payment now. The provider confirms first.')}
              </p>

              <Button
                label={t('Contact provider')}
                icon="pi pi-comments"
                className="w-full p-button-outlined"
                onClick={contactProvider}
              />

              <Link to={`/providers/${service.provider?.slug || service.provider?.id}`} className="service-provider-card">
                <div className="service-provider-avatar">
                  {service.provider?.businessName?.charAt(0) || 'P'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="service-provider-name">
                    {service.provider?.businessName}
                    {service.provider?.isVerified && (
                      <i className="pi pi-verified text-primary ml-1" title={t('Verified by WeddingBook')} aria-label={t('Verified')} />
                    )}
                  </p>
                  <p className="service-provider-meta">
                    {Number(service.provider?.avgRating) > 0 && (
                      <>
                        <i className="pi pi-star-fill text-yellow-500" aria-hidden="true" />{' '}
                        {Number(service.provider?.avgRating).toFixed(1)} ({service.provider?.reviewCount}) ·{' '}
                      </>
                    )}
                    {service.provider?.createdAt &&
                      t('On WeddingBook since {{year}}', { year: new Date(service.provider.createdAt).getFullYear() })}
                  </p>
                  <p className="service-provider-link">{t('View profile')}</p>
                </div>
                <i className="pi pi-chevron-right text-color-secondary" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Booking Dialog */}
      {/* Sticky booking bar (phones) */}
      <div className="service-mobile-bar" role="region" aria-label={t('Book this service')}>
        <div>
          <strong>{priceLabel(service)}</strong>
          {selectedDate && <span className="text-sm text-color-secondary">{formatDate(selectedDate)}</span>}
        </div>
        <Button
          label={selectedDate ? t('Request') : t('Check availability')}
          onClick={selectedDate ? () => setBookingDialogVisible(true) : scrollToBooking}
        />
      </div>

      <Dialog
        header={t('Confirm your booking')}
        visible={bookingDialogVisible}
        onHide={() => setBookingDialogVisible(false)}
        style={{ width: '500px' }}
        footer={
          <>
            <Button
              label={t('Cancel')}
              icon="pi pi-times"
              onClick={() => setBookingDialogVisible(false)}
              className="p-button-text"
            />
            <Button
              label={isAuthenticated ? t('Send request') : t('Log in to send request')}
              icon={isAuthenticated ? 'pi pi-send' : 'pi pi-sign-in'}
              onClick={handleBooking}
              loading={bookingLoading}
            />
          </>
        }
      >
        <div>
          <div className="confirm-booking-summary">
            <p className="confirm-booking-summary-title">{service.name}</p>
            <div className="confirm-booking-summary-row">
              <i className="pi pi-calendar" />
              {selectedDate && formatDate(selectedDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>

          <div className="confirm-booking-lines">
            <div className="confirm-booking-line">
              <span>
                {service.name}
                {isHourly && bookedHours(startTime, endTime) != null && (
                  <span className="text-color-secondary">
                    {' · '}
                    {t('{{price}} × {{hours}} h', {
                      price: formatTND(service.basePrice),
                      hours: String(bookedHours(startTime, endTime)).replace('.', ','),
                    })}
                  </span>
                )}
              </span>
              <span>{formatTND(servicePriceFor(service, startTime, endTime))}</span>
            </div>
            {service.packages
              ?.filter((pkg) => selectedPackages.includes(pkg.id))
              .map((pkg) => (
                <div key={pkg.id} className="confirm-booking-line">
                  <span>
                    <i className="pi pi-plus-circle" /> {pkg.name}
                  </span>
                  <span>+{formatTND(pkg.price)}</span>
                </div>
              ))}
          </div>

          <div className="grid formgrid">
            <div className="col-12 sm:col-6 field">
              <label htmlFor="event-type" className="service-booking-label">{t('Occasion')}</label>
              <Dropdown
                inputId="event-type"
                value={eventType}
                options={EVENT_TYPE_OPTIONS}
                onChange={(e) => setEventType(e.value)}
                className="w-full"
              />
            </div>
            <div className="col-12 sm:col-6 field">
              <label htmlFor="guests" className="service-booking-label">{t('Guests')}</label>
              <InputNumber
                inputId="guests"
                value={guestCount}
                onValueChange={(e) => setGuestCount(e.value ?? null)}
                min={1}
                max={service.capacityMax ?? undefined}
                placeholder={capacityLabel(service) ?? t('Approximate number')}
                className="w-full"
              />
            </div>
            {isHourly && (
              <>
                <div className="col-6 field">
                  <label htmlFor="start-time" className="service-booking-label">{t('From')}</label>
                  <input
                    id="start-time"
                    type="time"
                    className="p-inputtext p-component w-full"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div className="col-6 field">
                  <label htmlFor="end-time" className="service-booking-label">{t('To')}</label>
                  <input
                    id="end-time"
                    type="time"
                    className="p-inputtext p-component w-full"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>

          <div className="field">
            <label htmlFor="booking-notes" className="service-booking-label">{t('Notes for provider')}</label>
            <InputTextarea
              id="booking-notes"
              value={bookingNotes}
              onChange={(e) => setBookingNotes(e.target.value)}
              rows={3}
              className="w-full"
              placeholder={t('Any special requests or details...')}
            />
          </div>

          <div className="confirm-booking-total">
            <span className="confirm-booking-total-label">{t('Total amount')}</span>
            <span className="confirm-booking-total-value">
              {formatTND(calculateTotalPrice())}
            </span>
          </div>

          <p className="confirm-booking-note">
            <strong>{t('Cancellation ({{policy}}):', { policy: cancellationPolicy(service.provider?.cancellationPolicy).label })}</strong>{' '}
            {cancellationPolicy(service.provider?.cancellationPolicy).summary}
          </p>

          <p className="confirm-booking-note">
            {t('By confirming, you agree to our terms of service. A deposit may be required to complete the booking.')}
          </p>
        </div>
      </Dialog>
    </div>
  );
}
