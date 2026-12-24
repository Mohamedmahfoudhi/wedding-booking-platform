import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Button } from 'primereact/button';
import { Calendar } from 'primereact/calendar';
import { toLocalDateString } from '../../utils/format';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Toast } from 'primereact/toast';
import { Skeleton } from 'primereact/skeleton';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { InputTextarea } from 'primereact/inputtextarea';
import { availabilityApi, providerServicesApi } from '../../api/client';
import WorkingHoursDialog from '../../components/provider/WorkingHoursDialog';
import { Service, Booking } from '../../types';
import { localeTag, t, tn } from '../../i18n';

const bookingClientName = (b: Booking): string => {
  if (b.client) {
    return `${b.client.firstName ?? ''} ${b.client.lastName ?? ''}`.trim();
  }
  return b.clientName?.trim() || '';
};

interface BlockedDate {
  id: string;
  date: Date;
  serviceId?: string;
  serviceName?: string;
  reason?: string;
}

export default function ProviderCalendar() {
  const toast = useRef<Toast>(null);
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState<Service[]>([]);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [blockDialogVisible, setBlockDialogVisible] = useState(false);
  const [dateRange, setDateRange] = useState<Date[] | null>(null);
  const [blockAllServices, setBlockAllServices] = useState(true);
  const [blockReason, setBlockReason] = useState('');
  const [dialogServiceId, setDialogServiceId] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState(new Date());
  const [unblockTarget, setUnblockTarget] = useState<BlockedDate | null>(null);
  const [unblocking, setUnblocking] = useState(false);
  const [hoursVisible, setHoursVisible] = useState(false);
  const notify = useCallback(
    (severity: 'success' | 'error', summary: string, detail?: string) =>
      toast.current?.show({ severity, summary, detail }),
    [],
  );

  useEffect(() => {
    loadServices();
  }, []);

  useEffect(() => {
    loadCalendarData();
  }, [selectedMonth, services]);

  const loadServices = async () => {
    try {
      const response = await providerServicesApi.getAll(1, 100);
      setServices(response.data.data?.services || []);
    } catch (error) {
      console.error('Failed to load services', error);
    }
  };

  const loadCalendarData = async () => {
    setLoading(true);
    try {
      const startDate = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth(), 1);
      const endDate = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 0);
      // Plain calendar dates: toISOString() would shift local midnight to the previous
      // UTC day east of Greenwich and drop the month's last day.
      const startIso = toLocalDateString(startDate);
      const endIso = toLocalDateString(endDate);

      // One request for the whole month: bookings and blocked dates of all services.
      const response = await availabilityApi.getProviderCalendar(startIso, endIso);
      const data = response.data.data || {};
      setBlockedDates(
        (data.blockedDates || []).map(
          (d: { id: string; date: string; serviceId: string; service?: { name?: string }; reason?: string }) => ({
            id: d.id,
            date: new Date(d.date),
            serviceId: d.serviceId,
            serviceName: d.service?.name,
            reason: d.reason,
          }),
        ),
      );
      setBookings(data.bookings || []);
    } catch (error) {
      console.error('Failed to load calendar data', error);
    } finally {
      setLoading(false);
    }
  };

  const handleBlockDates = async () => {
    if (!dateRange || dateRange.length === 0) {
      toast.current?.show({
        severity: 'warn',
        summary: t('Warning'),
        detail: t('Please select dates to block'),
      });
      return;
    }

    try {
      const dates = [];
      const startDate = dateRange[0];
      const endDate = dateRange[1] || dateRange[0];

      for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        dates.push(`${y}-${m}-${day}`);
      }

      const targets = blockAllServices
        ? services.map((s) => s.id)
        : dialogServiceId
          ? [dialogServiceId]
          : [];

      if (targets.length === 0) {
        toast.current?.show({
          severity: 'warn',
          summary: t('Select a service'),
          detail: t('Pick a service or enable "Block for all services"'),
        });
        return;
      }

      const existingKeys = new Set(
        blockedDates.map((b) => `${b.serviceId}:${toLocalKey(b.date)}`),
      );

      let newBlocks = 0;
      let skipped = 0;
      const requests: Promise<any>[] = [];

      for (const sid of targets) {
        const freshDates = dates.filter((date) => !existingKeys.has(`${sid}:${date}`));
        skipped += dates.length - freshDates.length;
        if (freshDates.length === 0) continue;
        newBlocks += freshDates.length;
        const payload = freshDates.map((date) => ({
          date,
          ...(blockReason ? { reason: blockReason } : {}),
        }));
        requests.push(availabilityApi.blockDates(sid, payload));
      }

      if (newBlocks === 0) {
        toast.current?.show({
          severity: 'info',
          summary: t('Nothing to block'),
          detail: t('All selected dates are already blocked for the chosen scope.'),
        });
        return;
      }

      await Promise.all(requests);

      toast.current?.show({
        severity: 'success',
        summary: t('Success'),
        detail:
          skipped > 0
            ? tn('{{count}} new block added • {{skipped}} already existed', '{{count}} new blocks added • {{skipped}} already existed', newBlocks, { skipped })
            : tn('{{count}} block added successfully', '{{count}} blocks added successfully', newBlocks),
      });

      setBlockDialogVisible(false);
      setDateRange(null);
      setBlockReason('');
      setDialogServiceId(null);
      loadCalendarData();
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: t('Failed to block dates'),
      });
    }
  };

  const handleUnblockDate = (blockedDate: BlockedDate) => {
    setUnblockTarget(blockedDate);
  };

  const confirmUnblock = async () => {
    if (!unblockTarget?.serviceId) return;
    setUnblocking(true);
    try {
      await availabilityApi.unblockDate(unblockTarget.serviceId, unblockTarget.id);
      toast.current?.show({
        severity: 'success',
        summary: t('Success'),
        detail: t('Date unblocked'),
      });
      setUnblockTarget(null);
      loadCalendarData();
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: t('Failed to unblock date'),
      });
    } finally {
      setUnblocking(false);
    }
  };

  const toLocalKey = (input: Date | string): string => {
    const d = input instanceof Date ? input : new Date(input);
    const plain = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input);
    const y = plain ? d.getUTCFullYear() : d.getFullYear();
    const m = plain ? d.getUTCMonth() : d.getMonth();
    const day = plain ? d.getUTCDate() : d.getDate();
    return `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };

  const getDateInfo = (date: Date, respectFilter = false) => {
    const dateStr = toLocalKey(date);
    let blocks = blockedDates.filter((b) => toLocalKey(b.date) === dateStr);
    let dayBookings = bookings.filter(
      (b) => toLocalKey(b.eventDate as unknown as string) === dateStr,
    );
    if (respectFilter && selectedService) {
      blocks = blocks.filter((b) => b.serviceId === selectedService);
      dayBookings = dayBookings.filter((b) => b.service?.id === selectedService);
    }
    return { blocks, bookings: dayBookings };
  };

  const stats = useMemo(() => {
    const confirmed = bookings.filter((b) => b.status === 'confirmed').length;
    const pending = bookings.filter((b) => b.status === 'pending').length;
    const blockedCount = blockedDates.length;
    const now = new Date();
    const upcoming = bookings.filter(
      (b) => b.status === 'confirmed' && new Date(b.eventDate) >= now,
    ).length;
    return { confirmed, pending, blockedCount, upcoming };
  }, [bookings, blockedDates]);

  const upcomingBookings = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'confirmed' && new Date(b.eventDate) >= new Date())
        .sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime())
        .slice(0, 5),
    [bookings],
  );

  const dateTemplate = (date: { day: number; month: number; year: number; selectable: boolean }) => {
    const d = new Date(date.year, date.month, date.day);
    const { blocks, bookings: dayBookings } = getDateInfo(d, true);
    const confirmedCount = dayBookings.filter((b) => b.status !== 'pending').length;
    const pendingCount = dayBookings.length - confirmedCount;
    const hasBookings = confirmedCount > 0;
    const hasBlocks = blocks.length > 0;

    const modifierClass = hasBlocks
      ? 'is-blocked'
      : hasBookings
        ? 'is-booked'
        : '';

    return (
      <div className={`calendar-cell ${modifierClass}`}>
        <span className="calendar-cell-day">{date.day}</span>
        {(hasBookings || pendingCount > 0 || hasBlocks) && (
          <div className="calendar-cell-dots">
            {hasBookings && (
              <span
                className="calendar-cell-dot calendar-cell-dot--booking"
                title={tn('{{count}} confirmed booking', '{{count}} confirmed bookings', confirmedCount)}
              />
            )}
            {pendingCount > 0 && (
              <span
                className="calendar-cell-dot calendar-cell-dot--pending"
                title={tn('{{count}} pending request', '{{count}} pending requests', pendingCount)}
              />
            )}
            {hasBlocks && (
              <span
                className="calendar-cell-dot calendar-cell-dot--blocked"
                title={t('Blocked ({{count}})', { count: blocks.length })}
              />
            )}
          </div>
        )}
      </div>
    );
  };

  if (loading && services.length === 0) {
    return (
      <div>
        <Skeleton width="240px" height="2rem" className="mb-4" />
        <div className="grid mb-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="col-6 lg:col-3">
              <Skeleton height="88px" borderRadius="12px" />
            </div>
          ))}
        </div>
        <div className="grid">
          <div className="col-12 lg:col-8">
            <Skeleton height="500px" borderRadius="12px" />
          </div>
          <div className="col-12 lg:col-4">
            <Skeleton height="500px" borderRadius="12px" />
          </div>
        </div>
      </div>
    );
  }

  const statusChip = (status?: string) => {
    const map: Record<string, { bg: string; color: string; label: string }> = {
      confirmed: { bg: '#dcfce7', color: '#16a34a', label: t('Confirmed') },
      pending: { bg: '#fef3c7', color: '#d97706', label: t('Pending') },
      completed: { bg: '#e0e7ff', color: '#4f46e5', label: t('Completed') },
      cancelled: { bg: '#fee2e2', color: '#dc2626', label: t('Cancelled') },
    };
    const cfg = map[status || ''] || { bg: '#f3f4f6', color: '#4b5563', label: status || '—' };
    return (
      <span
        className="calendar-status-chip"
        style={{ background: cfg.bg, color: cfg.color }}
      >
        {cfg.label}
      </span>
    );
  };

  return (
    <div className="calendar-page">
      <Toast ref={toast} />
      <ConfirmDialog />
      <WorkingHoursDialog
        visible={hoursVisible}
        onHide={() => setHoursVisible(false)}
        onSaved={() => loadCalendarData()}
        notify={notify}
      />

      <div className="calendar-header">
        <div>
          <h2 className="calendar-title">{t('Calendar & Availability')}</h2>
          <p className="calendar-subtitle">
            {t('Track your bookings, block days off, and stay ahead of your schedule.')}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Dropdown
            value={selectedService}
            onChange={(e) => setSelectedService(e.value)}
            options={services.map((s) => ({ label: s.name, value: s.id }))}
            placeholder={t('Filter by service')}
            className="calendar-service-filter"
          />
          <Button
            label={t('Working hours')}
            icon="pi pi-clock"
            className="p-button-outlined"
            onClick={() => setHoursVisible(true)}
          />
          <Button
            label={t('Block Dates')}
            icon="pi pi-ban"
            onClick={() => setBlockDialogVisible(true)}
          />
        </div>
      </div>

      <div className="grid mb-3">
        <div className="col-6 lg:col-3">
          <div className="services-stat-card">
            <div className="services-stat-icon" style={{ backgroundColor: '#dcfce7' }}>
              <i className="pi pi-check-circle text-xl" style={{ color: '#16a34a' }} />
            </div>
            <div className="flex flex-column">
              <span className="text-sm text-color-secondary">{t('Confirmed (month)')}</span>
              <span className="text-2xl font-bold text-color">{stats.confirmed}</span>
            </div>
          </div>
        </div>
        <div className="col-6 lg:col-3">
          <div className="services-stat-card">
            <div className="services-stat-icon" style={{ backgroundColor: '#fef3c7' }}>
              <i className="pi pi-clock text-xl" style={{ color: '#d97706' }} />
            </div>
            <div className="flex flex-column">
              <span className="text-sm text-color-secondary">{t('Pending')}</span>
              <span className="text-2xl font-bold text-color">{stats.pending}</span>
            </div>
          </div>
        </div>
        <div className="col-6 lg:col-3">
          <div className="services-stat-card">
            <div className="services-stat-icon" style={{ backgroundColor: '#fee2e2' }}>
              <i className="pi pi-ban text-xl" style={{ color: '#dc2626' }} />
            </div>
            <div className="flex flex-column">
              <span className="text-sm text-color-secondary">{t('Blocked days')}</span>
              <span className="text-2xl font-bold text-color">{stats.blockedCount}</span>
            </div>
          </div>
        </div>
        <div className="col-6 lg:col-3">
          <div className="services-stat-card">
            <div className="services-stat-icon" style={{ backgroundColor: '#e0e7ff' }}>
              <i className="pi pi-calendar text-xl" style={{ color: '#4f46e5' }} />
            </div>
            <div className="flex flex-column">
              <span className="text-sm text-color-secondary">{t('Upcoming')}</span>
              <span className="text-2xl font-bold text-color">{stats.upcoming}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid">
        <div className="col-12 lg:col-8">
          <div className="calendar-card">
            <Calendar
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.value as Date)}
              inline
              className="w-full calendar-inline"
              dateTemplate={dateTemplate}
              viewDate={selectedMonth}
              onViewDateChange={(e) => setSelectedMonth(e.value as Date)}
            />

            <div className="calendar-legend">
              <div className="calendar-legend-item">
                <span className="calendar-cell-dot calendar-cell-dot--booking" />
                <span>{t('Confirmed')}</span>
              </div>
              <div className="calendar-legend-item">
                <span className="calendar-cell-dot calendar-cell-dot--pending" />
                <span>{t('Pending request')}</span>
              </div>
              <div className="calendar-legend-item">
                <span className="calendar-cell-dot calendar-cell-dot--blocked" />
                <span>{t('Blocked')}</span>
              </div>
              <div className="calendar-legend-item">
                <span className="calendar-legend-swatch calendar-legend-swatch--today" />
                <span>{t('Today')}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 lg:col-4">
          {selectedDate && (() => {
            const { blocks, bookings: dayBookings } = getDateInfo(selectedDate);
            return (
              <div className="calendar-side-card mb-3">
                <div className="calendar-side-head">
                  <span className="calendar-side-caption">{t('Selected date')}</span>
                  <h3>
                    {selectedDate.toLocaleDateString(localeTag(), {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </h3>
                  <span className="calendar-side-year">
                    {selectedDate.getFullYear()}
                  </span>
                </div>

                {blocks.length > 0 && (
                  <div className="calendar-section">
                    <div className="calendar-section-head">
                      <i className="pi pi-ban" style={{ color: '#dc2626' }} />
                      <span>{t('Blocked services')}</span>
                      <span className="calendar-section-count">{blocks.length}</span>
                    </div>
                    <div className="calendar-block-list">
                      {blocks.map((block) => (
                        <div key={block.id} className="calendar-block-item">
                          <div className="flex-1 min-w-0">
                            <p className="calendar-block-service-name">
                              {block.serviceName || t('Service')}
                            </p>
                            {block.reason && (
                              <p className="calendar-block-service">{block.reason}</p>
                            )}
                          </div>
                          <Button
                            icon="pi pi-unlock"
                            className="p-button-rounded p-button-text p-button-sm"
                            tooltip={t('Unblock')}
                            tooltipOptions={{ position: 'top' }}
                            onClick={() => handleUnblockDate(block)}
        aria-label={t('Unblock')}
      />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {dayBookings.length > 0 && (
                  <div className="calendar-section">
                    <div className="calendar-section-head">
                      <i className="pi pi-calendar-plus" style={{ color: '#16a34a' }} />
                      <span>{t('Bookings')}</span>
                      <span className="calendar-section-count">{dayBookings.length}</span>
                    </div>
                    <div className="calendar-booking-list">
                      {dayBookings.map((booking) => {
                        const name = bookingClientName(booking);
                        return (
                        <div key={booking.id} className="calendar-booking-item">
                          <div className="calendar-booking-avatar">
                            {(name[0] || '?').toUpperCase()}
                          </div>
                          <div className="calendar-booking-body">
                            <div className="calendar-booking-name">
                              {name || t('Guest')}
                            </div>
                            <div className="calendar-booking-service">
                              {booking.service?.name}
                            </div>
                          </div>
                          {statusChip(booking.status)}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {blocks.length === 0 && dayBookings.length === 0 && (
                  <div className="calendar-side-empty">
                    <i className="pi pi-calendar-plus" />
                    <p>{t('No bookings on this date')}</p>
                    <span>{t('The day is fully available.')}</span>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="calendar-side-card">
            <div className="calendar-side-head">
              <span className="calendar-side-caption">{t('Coming up')}</span>
              <h3>{t('Upcoming Bookings')}</h3>
            </div>

            {upcomingBookings.length === 0 ? (
              <div className="calendar-side-empty">
                <i className="pi pi-inbox" />
                <p>{t('No upcoming bookings')}</p>
                <span>{t('Your confirmed bookings will appear here.')}</span>
              </div>
            ) : (
              <div className="calendar-upcoming-list">
                {upcomingBookings.map((booking) => {
                  const d = new Date(booking.eventDate);
                  return (
                    <div key={booking.id} className="calendar-upcoming-item">
                      <div className="calendar-upcoming-date">
                        <span className="calendar-upcoming-month">
                          {d.toLocaleDateString(localeTag(), { month: 'short' })}
                        </span>
                        <span className="calendar-upcoming-day">{d.getDate()}</span>
                      </div>
                      <div className="calendar-upcoming-body">
                        <div className="calendar-upcoming-name">
                          {booking.service?.name}
                        </div>
                        <div className="calendar-upcoming-client">
                          <i className="pi pi-user" />
                          <span>
                            {bookingClientName(booking) || t('Guest')}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <Dialog
        visible={blockDialogVisible}
        onHide={() => setBlockDialogVisible(false)}
        style={{ width: '520px' }}
        breakpoints={{ '640px': '95vw' }}
        showHeader={false}
        contentClassName="block-dialog-content"
        className="block-dialog"
        dismissableMask
      >
        {(() => {
          const startDate = dateRange?.[0];
          const endDate = dateRange?.[1];
          const dayCount =
            startDate && endDate
              ? Math.round(
                  (new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate()).getTime() -
                    new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate()).getTime()) /
                    (1000 * 60 * 60 * 24),
                ) + 1
              : startDate
                ? 1
                : 0;

          const affectedBookings =
            startDate && bookings.length > 0
              ? bookings.filter((b) => {
                  const bd = new Date(b.eventDate);
                  const rangeEnd = endDate || startDate;
                  return bd >= startDate && bd <= rangeEnd;
                }).length
              : 0;

          const fmt = (d: Date) =>
            d.toLocaleDateString(localeTag(), { month: 'short', day: 'numeric', year: 'numeric' });

          const targetsCount = blockAllServices
            ? services.length
            : dialogServiceId
              ? 1
              : 0;

          const targetIds = blockAllServices
            ? services.map((s) => s.id)
            : dialogServiceId
              ? [dialogServiceId]
              : [];

          let existingBlocks = 0;
          if (startDate && targetIds.length > 0) {
            const rangeEnd = endDate || startDate;
            const existingKeys = new Set(
              blockedDates.map((b) => `${b.serviceId}:${toLocalKey(b.date)}`),
            );
            for (
              let d = new Date(startDate);
              d <= rangeEnd;
              d.setDate(d.getDate() + 1)
            ) {
              const key = toLocalKey(d);
              for (const sid of targetIds) {
                if (existingKeys.has(`${sid}:${key}`)) existingBlocks += 1;
              }
            }
          }

          const totalIntended = dayCount * targetsCount;
          const newBlocks = Math.max(0, totalIntended - existingBlocks);

          return (
            <>
              <div className="block-dialog-header">
                <div className="block-dialog-icon">
                  <i className="pi pi-ban" />
                </div>
                <div className="flex-1">
                  <h3 className="block-dialog-title">{t('Block Dates')}</h3>
                  <p className="block-dialog-subtitle">
                    {t('Prevent bookings on specific days — perfect for holidays, personal time, or maintenance.')}
                  </p>
                </div>
                <button
                  type="button"
                  className="block-dialog-close"
                  onClick={() => setBlockDialogVisible(false)}
                  aria-label={t('Close')}
                >
                  <i className="pi pi-times" />
                </button>
              </div>

              <div className="block-dialog-body">
                <div>
                  <div className="block-dialog-field-head">
                    <span id="block-range-label" className="services-form-label m-0">{t('Date range')}</span>
                    {dayCount > 0 && (
                      <span className="block-dialog-daycount">
                        {tn('{{count}} day', '{{count}} days', dayCount)}
                      </span>
                    )}
                  </div>
                  {startDate && (
                    <div className="block-dialog-range" role="group" aria-labelledby="block-range-label">
                      <div className="block-dialog-range-item">
                        <span>{t('From')}</span>
                        <strong>{fmt(startDate)}</strong>
                      </div>
                      <i className="pi pi-arrow-right block-dialog-range-arrow" />
                      <div className="block-dialog-range-item">
                        <span>{t('To')}</span>
                        <strong>{endDate ? fmt(endDate) : fmt(startDate)}</strong>
                      </div>
                    </div>
                  )}
                  <Calendar
                    value={dateRange}
                    onChange={(e) => setDateRange(e.value as Date[])}
                    selectionMode="range"
                    inline
                    minDate={new Date()}
                    className="w-full calendar-inline"
                  />
                </div>

                {affectedBookings > 0 && (
                  <div className="block-dialog-warning">
                    <i className="pi pi-exclamation-triangle" />
                    <div>
                      <strong>{t('Heads up')}</strong>
                      <p>
                        {tn("{{count}} existing booking is scheduled in this range. Blocking won't cancel it; it only prevents new bookings.", "{{count}} existing bookings are scheduled in this range. Blocking won't cancel them; it only prevents new bookings.", affectedBookings)}
                      </p>
                    </div>
                  </div>
                )}

                {existingBlocks > 0 && (
                  <div className="block-dialog-warning block-dialog-warning--info">
                    <i className="pi pi-info-circle" />
                    <div>
                      <strong>{t('Already blocked')}</strong>
                      <p>
                        {tn('{{count}} of the selected date/service combinations is already blocked and will be skipped.', '{{count}} of the selected date/service combinations are already blocked and will be skipped.', existingBlocks)}
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <span id="block-scope-label" className="services-form-label">{t('Apply to')}</span>
                  <div className="block-dialog-scope" role="radiogroup" aria-labelledby="block-scope-label">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={blockAllServices}
                      className={`block-dialog-scope-option ${blockAllServices ? 'is-active' : ''}`}
                      onClick={() => setBlockAllServices(true)}
                    >
                      <div className="block-dialog-scope-icon">
                        <i className="pi pi-globe" />
                      </div>
                      <div className="text-left">
                        <div className="block-dialog-scope-title">{t('All services')}</div>
                        <div className="block-dialog-scope-sub">
                          {tn('Blocks {{count}} service', 'Blocks {{count}} services', services.length)}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!blockAllServices}
                      className={`block-dialog-scope-option ${!blockAllServices ? 'is-active' : ''}`}
                      onClick={() => setBlockAllServices(false)}
                    >
                      <div className="block-dialog-scope-icon">
                        <i className="pi pi-list" />
                      </div>
                      <div className="text-left">
                        <div className="block-dialog-scope-title">{t('One service')}</div>
                        <div className="block-dialog-scope-sub">{t('Pick a specific listing')}</div>
                      </div>
                    </button>
                  </div>
                  {!blockAllServices && (
                    <Dropdown
                      value={dialogServiceId}
                      onChange={(e) => setDialogServiceId(e.value)}
                      options={services.map((s) => ({ label: s.name, value: s.id }))}
                      placeholder={t('Select a service')}
                      className="w-full mt-2"
                    />
                  )}
                </div>

                <div>
                  <label htmlFor="reason-optional" className="services-form-label">
                    {t('Reason')} <span className="block-dialog-optional">{t('Optional')}</span>
                  </label>
                  <InputTextarea id="reason-optional"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder={t('e.g., Holiday, personal time off, equipment maintenance...')}
                    rows={2}
                    autoResize
                    className="w-full"
                  />
                </div>
              </div>

              <div className="block-dialog-footer">
                <div className="block-dialog-footer-summary">
                  {dayCount > 0 && targetsCount > 0 ? (
                    newBlocks > 0 ? (
                      <span>
                        <strong>{tn('Adding {{count}} new block', 'Adding {{count}} new blocks', newBlocks)}</strong>
                        {existingBlocks > 0 && (
                          <> {t('({{count}} already blocked)', { count: existingBlocks })}</>
                        )}
                      </span>
                    ) : (
                      <span>{t('All selected dates are already blocked')}</span>
                    )
                  ) : (
                    <span>{t('Select dates and scope to continue')}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    label={t('Cancel')}
                    className="p-button-text"
                    onClick={() => setBlockDialogVisible(false)}
                  />
                  <Button
                    label={t('Block Dates')}
                    icon="pi pi-ban"
                    onClick={handleBlockDates}
                    disabled={dayCount === 0 || targetsCount === 0 || newBlocks === 0}
                  />
                </div>
              </div>
            </>
          );
        })()}
      </Dialog>

      <Dialog
        visible={!!unblockTarget}
        onHide={() => !unblocking && setUnblockTarget(null)}
        style={{ width: '440px' }}
        breakpoints={{ '640px': '95vw' }}
        showHeader={false}
        contentClassName="unblock-dialog-content"
        className="unblock-dialog"
        dismissableMask={!unblocking}
      >
        {unblockTarget && (
          <>
            <div className="unblock-dialog-header">
              <div className="unblock-dialog-icon">
                <i className="pi pi-unlock" />
              </div>
              <h3 className="unblock-dialog-title">{t('Unblock this date?')}</h3>
              <p className="unblock-dialog-subtitle">
                {t('Customers will be able to book this date again.')}
              </p>
            </div>

            <div className="unblock-dialog-body">
              <div className="unblock-dialog-detail">
                <div className="unblock-dialog-detail-icon">
                  <i className="pi pi-calendar" />
                </div>
                <div>
                  <span className="unblock-dialog-detail-label">{t('Date')}</span>
                  <strong>
                    {unblockTarget.date.toLocaleDateString(localeTag(), {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </strong>
                </div>
              </div>

              {unblockTarget.serviceName && (
                <div className="unblock-dialog-detail">
                  <div className="unblock-dialog-detail-icon">
                    <i className="pi pi-briefcase" />
                  </div>
                  <div>
                    <span className="unblock-dialog-detail-label">{t('Service')}</span>
                    <strong>{unblockTarget.serviceName}</strong>
                  </div>
                </div>
              )}

              {unblockTarget.reason && (
                <div className="unblock-dialog-detail">
                  <div className="unblock-dialog-detail-icon">
                    <i className="pi pi-info-circle" />
                  </div>
                  <div>
                    <span className="unblock-dialog-detail-label">{t('Reason')}</span>
                    <strong>{unblockTarget.reason}</strong>
                  </div>
                </div>
              )}
            </div>

            <div className="unblock-dialog-footer">
              <Button
                label={t('Cancel')}
                className="p-button-text"
                onClick={() => setUnblockTarget(null)}
                disabled={unblocking}
              />
              <Button
                label={t('Unblock')}
                icon="pi pi-unlock"
                onClick={confirmUnblock}
                loading={unblocking}
                severity="success"
              />
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}
