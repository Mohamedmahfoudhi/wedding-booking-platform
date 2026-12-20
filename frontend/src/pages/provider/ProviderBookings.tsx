import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataTable, DataTablePageEvent } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputNumber } from 'primereact/inputnumber';
import { Dropdown } from 'primereact/dropdown';
import { MultiSelect } from 'primereact/multiselect';
import { Calendar } from 'primereact/calendar';
import { Skeleton } from 'primereact/skeleton';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { Checkbox } from 'primereact/checkbox';
import { AutoComplete } from 'primereact/autocomplete';
import BookingPayments from '../../components/bookings/BookingPayments';
import { OFFLINE_METHOD_OPTIONS, balanceDue } from '../../utils/payments';
import { providerBookingsApi, providerServicesApi } from '../../api/client';
import { Booking, BookingStatus, RecordPaymentInput, Service, ServicePackage } from '../../types';
import { servicePriceFor } from '../../utils/pricing';
import { formatDate, formatTND, toLocalDateString } from '../../utils/format';
import {
  apiErrorMessage,
  bookingStatusLabel,
  bookingStatusSeverity,
} from '../../utils/bookingStatus';
import { t, tn } from '../../i18n';

interface ManualBookingForm {
  serviceId: string;
  packageIds: string[];
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  eventDate: Date | null;
  startTime: string;
  endTime: string;
  guestCount: number | null;
  total: number | null;
  depositAmount: number | null;
  notes: string;
  paidNow: boolean;
  paidNowAmount: number | null;
  paidNowMethod: RecordPaymentInput['method'];
}

const emptyForm: ManualBookingForm = {
  serviceId: '',
  packageIds: [],
  clientName: '',
  clientEmail: '',
  clientPhone: '',
  eventDate: null,
  startTime: '',
  endTime: '',
  guestCount: null,
  total: null,
  depositAmount: null,
  notes: '',
  paidNow: false,
  paidNowAmount: null,
  paidNowMethod: 'cash',
};

interface BookingStats {
  totalBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  noShowBookings: number;
}

type StatusKey = 'all' | 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';

const STATUS_FILTERS: {
  key: StatusKey;
  label: string;
  status?: BookingStatus;
  countKey: keyof BookingStats;
}[] = [
  { key: 'all', label: t('All'), countKey: 'totalBookings' },
  { key: 'pending', label: t('Pending'), status: BookingStatus.PENDING, countKey: 'pendingBookings' },
  { key: 'confirmed', label: t('Confirmed'), status: BookingStatus.CONFIRMED, countKey: 'confirmedBookings' },
  { key: 'completed', label: t('Completed'), status: BookingStatus.COMPLETED, countKey: 'completedBookings' },
  { key: 'cancelled', label: t('Cancelled'), status: BookingStatus.CANCELLED, countKey: 'cancelledBookings' },
  { key: 'no_show', label: t('No-show'), status: BookingStatus.NO_SHOW, countKey: 'noShowBookings' },
];

const PAGE_SIZE = 10;

const timeToString = (date: Date | null) => {
  if (!date) return '';
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
};

const stringToTime = (value: string): Date | null => {
  if (!value) return null;
  const [h, m] = value.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
};

const clientDisplayName = (booking: Booking) =>
  (booking.client
    ? `${booking.client.firstName ?? ''} ${booking.client.lastName ?? ''}`.trim()
    : booking.clientName?.trim()) || t('Guest');

type ReasonDialog = { mode: 'reject' | 'cancel'; booking: Booking } | null;

interface DirectoryClient {
  key: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  bookings: number;
}

export default function ProviderBookings() {
  const [searchParams] = useSearchParams();
  const toast = useRef<Toast>(null);

  // List state (server-side pagination, filtering and search)
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [first, setFirst] = useState(0);
  const [statusKey, setStatusKey] = useState<StatusKey>(() => {
    // Links like /provider/bookings?status=pending open on that filter.
    const requested = searchParams.get('status');
    return STATUS_FILTERS.some((f) => f.key === requested) ? (requested as StatusKey) : 'all';
  });
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') ?? '');
  const [clientSuggestions, setClientSuggestions] = useState<DirectoryClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [initialLoad, setInitialLoad] = useState(true);
  const [stats, setStats] = useState<BookingStats | null>(null);

  // Dialog state
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [reasonDialog, setReasonDialog] = useState<ReasonDialog>(null);
  const [reason, setReason] = useState('');
  const [processing, setProcessing] = useState(false);

  // Manual booking
  const [services, setServices] = useState<Service[]>([]);
  const [createVisible, setCreateVisible] = useState(false);
  const [createForm, setCreateForm] = useState<ManualBookingForm>(emptyForm);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const status = STATUS_FILTERS.find((f) => f.key === statusKey)?.status;
      const response = await providerBookingsApi.getAll(
        first / PAGE_SIZE + 1,
        PAGE_SIZE,
        status,
        debouncedSearch,
      );
      setBookings(response.data.data?.bookings || []);
      setTotalRecords(response.data.data?.meta?.total ?? 0);
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: apiErrorMessage(error, 'Failed to load bookings'),
      });
    } finally {
      setLoading(false);
      setInitialLoad(false);
    }
  }, [first, statusKey, debouncedSearch]);

  const loadStats = useCallback(async () => {
    try {
      const response = await providerBookingsApi.getStats();
      setStats(response.data.data?.stats ?? null);
    } catch (error) {
      console.error('Failed to load booking stats', error);
    }
  }, []);

  const refresh = useCallback(() => {
    loadBookings();
    loadStats();
  }, [loadBookings, loadStats]);

  const notify = useCallback(
    (severity: 'success' | 'error', summary: string, detail?: string) =>
      toast.current?.show({ severity, summary, detail }),
    [],
  );

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  useEffect(() => {
    loadStats();
    providerServicesApi
      .getAll(1, 100)
      .then((response) => setServices(response.data.data?.services || []))
      .catch((error) => console.error('Failed to load services', error));
  }, [loadStats]);

  // Deep link (?id=...) opens the booking even if it isn't on the current page.
  useEffect(() => {
    const bookingId = searchParams.get('id');
    if (!bookingId) return;
    providerBookingsApi
      .getById(bookingId)
      .then((response) => {
        const booking = response.data.data?.booking;
        if (booking) {
          setSelectedBooking(booking);
          setDetailsVisible(true);
        }
      })
      .catch(() =>
        toast.current?.show({
          severity: 'warn',
          summary: t('Booking not found'),
          detail: t('This booking does not exist or is not yours.'),
        }),
      );
  }, [searchParams]);

  const changeStatus = (key: StatusKey) => {
    setStatusKey(key);
    setFirst(0);
  };

  const changeSearch = (value: string) => {
    setSearch(value);
    setFirst(0);
  };

  // ---------- Actions ----------

  const afterAction = (summary: string, detail: string) => {
    toast.current?.show({ severity: 'success', summary, detail });
    setDetailsVisible(false);
    refresh();
  };

  const handleConfirm = async (booking: Booking) => {
    setProcessing(true);
    try {
      const response = await providerBookingsApi.confirm(booking.id);
      const declined: number = response.data.data?.declinedRequests ?? 0;
      afterAction(
        t('Confirmed'),
        declined > 0
          ? tn(
              'Booking confirmed and the client notified. {{count}} other request for that date was declined automatically.',
              'Booking confirmed and the client notified. {{count}} other requests for that date were declined automatically.',
              declined,
            )
          : t('Booking confirmed. The client has been notified.'),
      );
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Could not confirm'),
        detail: apiErrorMessage(error, 'Failed to confirm booking'),
        life: 6000,
      });
    } finally {
      setProcessing(false);
    }
  };

  const openReasonDialog = (mode: 'reject' | 'cancel', booking: Booking) => {
    setReason('');
    setReasonDialog({ mode, booking });
  };

  const handleReasonSubmit = async () => {
    if (!reasonDialog) return;
    const { mode, booking } = reasonDialog;
    setProcessing(true);
    try {
      if (mode === 'reject') {
        await providerBookingsApi.reject(booking.id, reason.trim() || undefined);
        afterAction(t('Rejected'), t('Booking request rejected. The client has been notified.'));
      } else {
        await providerBookingsApi.cancel(booking.id, reason.trim() || undefined);
        afterAction(t('Cancelled'), t('Booking cancelled. The client has been notified.'));
      }
      setReasonDialog(null);
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: apiErrorMessage(error, mode === 'reject' ? 'Failed to reject booking' : 'Failed to cancel booking'),
      });
    } finally {
      setProcessing(false);
    }
  };

  const confirmThen = (
    message: string,
    header: string,
    icon: string,
    action: () => Promise<unknown>,
    success: [string, string],
  ) =>
    confirmDialog({
      message,
      header,
      icon,
      accept: async () => {
        try {
          await action();
          afterAction(...success);
        } catch (error) {
          toast.current?.show({
            severity: 'error',
            summary: t('Error'),
            detail: apiErrorMessage(error, 'Action failed'),
          });
        }
      },
    });

  const handleComplete = (booking: Booking) =>
    confirmThen(
      t('Mark this booking as completed? The client will be asked to leave a review.'),
      t('Complete booking'),
      'pi pi-check-circle',
      () => providerBookingsApi.complete(booking.id),
      [t('Completed'), t('Booking marked as completed')],
    );

  const handleNoShow = (booking: Booking) =>
    confirmThen(
      t('Mark this booking as a no-show? Use this when the client did not turn up.'),
      t('Mark as no-show'),
      'pi pi-user-minus',
      () => providerBookingsApi.markNoShow(booking.id),
      [t('Updated'), t('Booking marked as no-show')],
    );

  // ---------- Manual booking ----------

  const selectedService = useMemo(
    () => services.find((s) => s.id === createForm.serviceId) || null,
    [services, createForm.serviceId],
  );

  const packageOptions = useMemo(
    () =>
      (selectedService?.packages || []).map((p: ServicePackage) => ({
        label: `${p.name} — ${formatTND(p.price)}`,
        value: p.id,
      })),
    [selectedService],
  );

  // What the server will charge if no custom total is entered.
  const computedSubtotal = useMemo(() => {
    if (!selectedService) return null;
    return (selectedService.packages || [])
      .filter((p) => createForm.packageIds.includes(p.id))
      .reduce(
        (sum, p) => sum + Number(p.price),
        servicePriceFor(selectedService, createForm.startTime, createForm.endTime),
      );
  }, [selectedService, createForm.packageIds, createForm.startTime, createForm.endTime]);

  const handleCreate = async () => {
    const missing = !createForm.serviceId
      ? t('Pick a service for this booking')
      : !createForm.eventDate
        ? t('Pick the event date')
        : !createForm.clientName.trim()
          ? t('Enter the client name')
          : null;
    if (missing) {
      toast.current?.show({ severity: 'warn', summary: t('Missing information'), detail: missing });
      return;
    }

    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        serviceId: createForm.serviceId,
        eventDate: toLocalDateString(createForm.eventDate!),
        clientName: createForm.clientName.trim(),
      };
      if (createForm.packageIds.length > 0) payload.packageIds = createForm.packageIds;
      if (createForm.clientEmail.trim()) payload.clientEmail = createForm.clientEmail.trim();
      if (createForm.clientPhone.trim()) payload.clientPhone = createForm.clientPhone.trim();
      if (createForm.startTime) payload.startTime = createForm.startTime;
      if (createForm.endTime) payload.endTime = createForm.endTime;
      if (createForm.guestCount != null) payload.guestCount = createForm.guestCount;
      if (createForm.total != null) payload.total = createForm.total;
      if (createForm.depositAmount != null) payload.depositAmount = createForm.depositAmount;
      if (createForm.notes.trim()) payload.notes = createForm.notes.trim();
      if (createForm.paidNow) {
        if (!createForm.paidNowAmount || createForm.paidNowAmount <= 0) {
          toast.current?.show({
            severity: 'warn',
            summary: t('Missing information'),
            detail: t('Enter the amount received now, or untick "Payment received now"'),
          });
          setCreating(false);
          return;
        }
        payload.initialPayment = {
          amount: createForm.paidNowAmount,
          method: createForm.paidNowMethod,
        };
      }

      await providerBookingsApi.create(payload);
      toast.current?.show({
        severity: 'success',
        summary: t('Booking created'),
        detail: t('The booking has been added to your calendar'),
      });
      setCreateVisible(false);
      refresh();
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: apiErrorMessage(error, 'Failed to create booking'),
      });
    } finally {
      setCreating(false);
    }
  };

  // ---------- Rendering ----------

  const openDetails = (booking: Booking) => {
    setSelectedBooking(booking);
    setDetailsVisible(true);
  };

  const clientTemplate = (rowData: Booking) => {
    const name = clientDisplayName(rowData);
    const contact = rowData.client?.email || rowData.clientEmail || rowData.clientPhone || '';
    return (
      <div className="booking-service-cell">
        <div className="conversation-avatar" style={{ width: 36, height: 36, fontSize: '0.85rem' }}>
          {name.charAt(0).toUpperCase()}
        </div>
        <div className="booking-service-info">
          <span className="booking-service-name" style={{ cursor: 'default' }}>
            {name}
          </span>
          <span className="booking-service-meta">{contact}</span>
        </div>
      </div>
    );
  };

  const paymentTemplate = (row: Booking) => {
    if (row.status === BookingStatus.CANCELLED) return <span className="text-color-secondary">—</span>;
    const due = balanceDue(row.total, row.amountPaid);
    if (row.fullyPaid || due === 0) {
      return <Tag value={t('Paid')} severity="success" />;
    }
    return (
      <div className="flex flex-column">
        <span className="text-sm">
          {t('{{amount}} paid', { amount: formatTND(row.amountPaid ?? 0) })}
        </span>
        <span className="text-xs text-orange-600">{t('{{amount}} due', { amount: formatTND(due) })}</span>
      </div>
    );
  };

  const actionsTemplate = (rowData: Booking) => (
    <div className="flex gap-1">
      <Button
        icon="pi pi-eye"
        className="p-button-rounded p-button-text"
        tooltip={t('View details')}
        tooltipOptions={{ position: 'top' }}
        aria-label={t('View details')}
        onClick={() => openDetails(rowData)}
      />
      {rowData.status === BookingStatus.PENDING && (
        <>
          <Button
            icon="pi pi-check"
            className="p-button-rounded p-button-text p-button-success"
            tooltip={t('Confirm')}
            tooltipOptions={{ position: 'top' }}
            aria-label={t('Confirm')}
            onClick={() => handleConfirm(rowData)}
            disabled={processing}
          />
          <Button
            icon="pi pi-times"
            className="p-button-rounded p-button-text p-button-danger"
            tooltip={t('Reject')}
            tooltipOptions={{ position: 'top' }}
            aria-label={t('Reject')}
            onClick={() => openReasonDialog('reject', rowData)}
          />
        </>
      )}
      {rowData.status === BookingStatus.CONFIRMED && (
        <Button
          icon="pi pi-check-circle"
          className="p-button-rounded p-button-text"
          tooltip={t('Mark as completed')}
          tooltipOptions={{ position: 'top' }}
          aria-label={t('Mark as completed')}
          onClick={() => handleComplete(rowData)}
        />
      )}
    </div>
  );

  const detailsFooter = () => {
    if (!selectedBooking) return null;
    if (selectedBooking.status === BookingStatus.PENDING) {
      return (
        <div className="flex justify-content-end gap-2">
          <Button
            label={t('Reject')}
            icon="pi pi-times"
            className="p-button-danger p-button-outlined"
            onClick={() => openReasonDialog('reject', selectedBooking)}
          />
          <Button
            label={t('Confirm booking')}
            icon="pi pi-check"
            onClick={() => handleConfirm(selectedBooking)}
            loading={processing}
          />
        </div>
      );
    }
    if (selectedBooking.status === BookingStatus.CONFIRMED) {
      return (
        <div className="flex flex-wrap justify-content-end gap-2">
          <Button
            label={t('Cancel booking')}
            icon="pi pi-ban"
            className="p-button-danger p-button-text"
            onClick={() => openReasonDialog('cancel', selectedBooking)}
          />
          <Button
            label={t('No-show')}
            icon="pi pi-user-minus"
            className="p-button-secondary p-button-outlined"
            onClick={() => handleNoShow(selectedBooking)}
          />
          <Button
            label={t('Mark completed')}
            icon="pi pi-check-circle"
            onClick={() => handleComplete(selectedBooking)}
          />
        </div>
      );
    }
    return null;
  };

  if (initialLoad) {
    return (
      <div>
        <Skeleton width="180px" height="1.75rem" className="mb-4" />
        <Skeleton height="420px" style={{ borderRadius: 14 }} />
      </div>
    );
  }

  return (
    <div>
      <Toast ref={toast} />
      <ConfirmDialog />

      <div className="flex align-items-center justify-content-between mb-4 gap-2">
        <h2 className="text-2xl font-bold m-0">{t('Bookings')}</h2>
        <Button
          label={t('New booking')}
          icon="pi pi-plus"
          onClick={() => {
            setCreateForm(emptyForm);
            setCreateVisible(true);
          }}
        />
      </div>

      <div className="dashboard-panel">
        <div className="flex flex-column md:flex-row md:justify-content-between md:align-items-center gap-3 mb-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('Filter by status')}>
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={statusKey === f.key}
                onClick={() => changeStatus(f.key)}
                className={`services-filter-chip ${statusKey === f.key ? 'is-active' : ''}`}
              >
                {f.label}
                <span className="chip-count">{stats ? stats[f.countKey] : '–'}</span>
              </button>
            ))}
          </div>
          <span className="p-input-icon-left w-full md:w-20rem">
            <i className="pi pi-search" />
            <InputText
              value={search}
              onChange={(e) => changeSearch(e.target.value)}
              placeholder={t('Client, phone, booking #, service')}
              aria-label={t('Search bookings')}
              className="w-full"
            />
          </span>
        </div>

        <DataTable
          value={bookings}
          lazy
          paginator
          first={first}
          rows={PAGE_SIZE}
          totalRecords={totalRecords}
          onPage={(e: DataTablePageEvent) => setFirst(e.first)}
          loading={loading}
          responsiveLayout="stack" breakpoint="767.98px"
          emptyMessage={
            <div className="dashboard-empty">
              <div className="dashboard-empty-icon">
                <i className="pi pi-calendar" />
              </div>
              <p>{debouncedSearch ? t('No bookings match your search.') : t('No bookings in this view.')}</p>
            </div>
          }
        >
          <Column header={t('Client')} body={clientTemplate} />
          <Column field="service.name" header={t('Service')} />
          <Column header={t('Event date')} body={(row: Booking) => formatDate(row.eventDate)} />
          <Column
            header={t('Total')}
            body={(row: Booking) => <span className="font-semibold">{formatTND(row.total)}</span>}
          />
          <Column header={t('Payment')} body={paymentTemplate} />
          <Column
            header={t('Status')}
            body={(row: Booking) => (
              <Tag value={bookingStatusLabel(row.status)} severity={bookingStatusSeverity(row.status)} />
            )}
          />
          <Column body={actionsTemplate} style={{ width: '150px' }} />
        </DataTable>
      </div>

      {/* Booking Details Dialog */}
      <Dialog
        header={t('Booking details')}
        visible={detailsVisible}
        onHide={() => setDetailsVisible(false)}
        style={{ width: '600px' }}
        breakpoints={{ '640px': '95vw' }}
        className="booking-dialog"
        footer={detailsFooter()}
      >
        {selectedBooking && (
          <ProviderBookingDetails
            booking={selectedBooking}
            notify={notify}
            onPaymentChange={() => {
              loadBookings();
              loadStats();
            }}
          />
        )}
      </Dialog>

      {/* Create Booking Dialog */}
      <Dialog
        header={t('New booking')}
        visible={createVisible}
        onHide={() => setCreateVisible(false)}
        style={{ width: '640px' }}
        breakpoints={{ '700px': '95vw' }}
        className="booking-dialog"
        footer={
          <div className="flex justify-content-end gap-2">
            <Button
              label={t('Cancel')}
              className="p-button-text"
              onClick={() => setCreateVisible(false)}
            />
            <Button
              label={t('Create booking')}
              icon="pi pi-check"
              onClick={handleCreate}
              loading={creating}
            />
          </div>
        }
      >
        <div className="grid formgrid" style={{ padding: '1.25rem 1.5rem 0.25rem', margin: 0 }}>
          <div className="col-12">
            <div className="field">
              <label htmlFor="mb-service" className="services-form-label">{t('Service *')}</label>
              <Dropdown
                inputId="mb-service"
                value={createForm.serviceId}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, serviceId: e.value, packageIds: [] }))
                }
                options={services.map((s) => ({ label: s.name, value: s.id }))}
                placeholder={t('Select a service')}
                className="w-full"
                filter
              />
            </div>
          </div>

          {packageOptions.length > 0 && (
            <div className="col-12">
              <div className="field">
                <label htmlFor="mb-packages" className="services-form-label">{t('Add-ons (optional)')}</label>
                <MultiSelect
                  inputId="mb-packages"
                  value={createForm.packageIds}
                  onChange={(e) => setCreateForm((f) => ({ ...f, packageIds: e.value }))}
                  options={packageOptions}
                  placeholder={t('No add-ons')}
                  display="chip"
                  className="w-full"
                />
              </div>
            </div>
          )}

          <div className="col-12 md:col-6">
            <div className="field">
              <label htmlFor="mb-client-name" className="services-form-label">{t('Client name *')}</label>
              <AutoComplete
                inputId="mb-client-name"
                value={createForm.clientName}
                suggestions={clientSuggestions}
                completeMethod={async (e) => {
                  try {
                    const response = await providerBookingsApi.getClients(e.query);
                    setClientSuggestions(response.data.data?.clients || []);
                  } catch {
                    setClientSuggestions([]);
                  }
                }}
                field="name"
                itemTemplate={(c: DirectoryClient) => (
                  <div className="flex flex-column">
                    <span>{c.name}</span>
                    <small className="text-color-secondary">
                      {[c.phone, c.email].filter(Boolean).join(' · ')} · {tn('{{count}} booking', '{{count}} bookings', c.bookings)}
                    </small>
                  </div>
                )}
                onChange={(e) => {
                  const value = e.value as string | DirectoryClient;
                  if (typeof value === 'string') {
                    setCreateForm((f) => ({ ...f, clientName: value }));
                  } else if (value) {
                    // Returning client: fill in their known details
                    setCreateForm((f) => ({
                      ...f,
                      clientName: value.name ?? '',
                      clientEmail: value.email ?? f.clientEmail,
                      clientPhone: value.phone ?? f.clientPhone,
                    }));
                  }
                }}
                placeholder={t('e.g., Sarah Ben Ali')}
                className="w-full"
                inputClassName="w-full"
              />
            </div>
          </div>
          <div className="col-12 md:col-6">
            <div className="field">
              <label htmlFor="mb-client-phone" className="services-form-label">{t('Client phone')}</label>
              <InputText
                id="mb-client-phone"
                value={createForm.clientPhone}
                onChange={(e) => setCreateForm((f) => ({ ...f, clientPhone: e.target.value }))}
                placeholder="+216 ..."
                className="w-full"
              />
            </div>
          </div>
          <div className="col-12">
            <div className="field">
              <label htmlFor="mb-client-email" className="services-form-label">{t('Client email')}</label>
              <InputText
                id="mb-client-email"
                value={createForm.clientEmail}
                onChange={(e) => setCreateForm((f) => ({ ...f, clientEmail: e.target.value }))}
                placeholder={t('client@example.com')}
                className="w-full"
              />
            </div>
          </div>

          <div className="col-12 md:col-6">
            <div className="field">
              <label htmlFor="mb-date" className="services-form-label">{t('Event date *')}</label>
              <Calendar
                inputId="mb-date"
                value={createForm.eventDate}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, eventDate: (e.value as Date) || null }))
                }
                dateFormat="dd/mm/yy"
                showIcon
                minDate={new Date()}
                className="w-full"
              />
            </div>
          </div>
          <div className="col-6 md:col-3">
            <div className="field">
              <label htmlFor="mb-start" className="services-form-label">{t('Start time')}</label>
              <Calendar
                inputId="mb-start"
                value={stringToTime(createForm.startTime)}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, startTime: timeToString((e.value as Date) || null) }))
                }
                timeOnly
                hourFormat="24"
                className="w-full"
              />
            </div>
          </div>
          <div className="col-6 md:col-3">
            <div className="field">
              <label htmlFor="mb-end" className="services-form-label">{t('End time')}</label>
              <Calendar
                inputId="mb-end"
                value={stringToTime(createForm.endTime)}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, endTime: timeToString((e.value as Date) || null) }))
                }
                timeOnly
                hourFormat="24"
                className="w-full"
              />
            </div>
          </div>

          <div className="col-12 md:col-4">
            <div className="field">
              <label htmlFor="mb-guests" className="services-form-label">{t('Guests')}</label>
              <InputNumber
                inputId="mb-guests"
                value={createForm.guestCount}
                onValueChange={(e) => setCreateForm((f) => ({ ...f, guestCount: e.value ?? null }))}
                min={1}
                className="w-full"
              />
            </div>
          </div>
          <div className="col-12 md:col-4">
            <div className="field">
              <label htmlFor="mb-total" className="services-form-label">{t('Agreed total (TND)')}</label>
              <InputNumber
                inputId="mb-total"
                value={createForm.total}
                onValueChange={(e) => setCreateForm((f) => ({ ...f, total: e.value ?? null }))}
                min={0}
                maxFractionDigits={3}
                mode="decimal"
                className="w-full"
                placeholder={computedSubtotal != null ? formatTND(computedSubtotal) : undefined}
              />
              <small className="text-color-secondary">
                {computedSubtotal != null && createForm.total == null
                  ? t('Leave empty to use the listed price.')
                  : computedSubtotal != null && createForm.total! < computedSubtotal
                    ? t('Discount of {{amount}}', { amount: formatTND(computedSubtotal - createForm.total!) })
                    : ''}
              </small>
            </div>
          </div>
          <div className="col-12 md:col-4">
            <div className="field">
              <label htmlFor="mb-deposit" className="services-form-label">{t('Deposit (TND)')}</label>
              <InputNumber
                inputId="mb-deposit"
                value={createForm.depositAmount}
                onValueChange={(e) => setCreateForm((f) => ({ ...f, depositAmount: e.value ?? null }))}
                min={0}
                maxFractionDigits={3}
                mode="decimal"
                className="w-full"
              />
            </div>
          </div>

          <div className="col-12">
            <div className="field-checkbox mb-2">
              <Checkbox
                inputId="mb-paid-now"
                checked={createForm.paidNow}
                onChange={(e) =>
                  setCreateForm((f) => ({
                    ...f,
                    paidNow: !!e.checked,
                    paidNowAmount: f.paidNowAmount ?? f.depositAmount ?? null,
                  }))
                }
              />
              <label htmlFor="mb-paid-now">{t('Payment received now (e.g. the deposit)')}</label>
            </div>
          </div>
          {createForm.paidNow && (
            <>
              <div className="col-12 md:col-6">
                <div className="field">
                  <label htmlFor="mb-paid-amount" className="services-form-label">{t('Amount received (TND) *')}</label>
                  <InputNumber
                    inputId="mb-paid-amount"
                    value={createForm.paidNowAmount}
                    onValueChange={(e) => setCreateForm((f) => ({ ...f, paidNowAmount: e.value ?? null }))}
                    min={0}
                    maxFractionDigits={3}
                    mode="decimal"
                    className="w-full"
                  />
                </div>
              </div>
              <div className="col-12 md:col-6">
                <div className="field">
                  <label htmlFor="mb-paid-method" className="services-form-label">{t('Method *')}</label>
                  <Dropdown
                    inputId="mb-paid-method"
                    value={createForm.paidNowMethod}
                    options={OFFLINE_METHOD_OPTIONS}
                    onChange={(e) => setCreateForm((f) => ({ ...f, paidNowMethod: e.value }))}
                    className="w-full"
                  />
                </div>
              </div>
            </>
          )}

          <div className="col-12">
            <div className="field">
              <label htmlFor="mb-notes" className="services-form-label">{t('Notes')}</label>
              <InputTextarea
                id="mb-notes"
                value={createForm.notes}
                onChange={(e) => setCreateForm((f) => ({ ...f, notes: e.target.value }))}
                rows={3}
                className="w-full"
                placeholder={t('Internal notes about this booking...')}
              />
            </div>
          </div>
        </div>
      </Dialog>

      {/* Reject / Cancel Dialog */}
      <Dialog
        header={reasonDialog?.mode === 'cancel' ? t('Cancel booking') : t('Reject booking')}
        visible={reasonDialog !== null}
        onHide={() => setReasonDialog(null)}
        style={{ width: '420px' }}
        breakpoints={{ '480px': '95vw' }}
        footer={
          <div className="flex justify-content-end gap-2">
            <Button label={t('Back')} className="p-button-text" onClick={() => setReasonDialog(null)} />
            <Button
              label={reasonDialog?.mode === 'cancel' ? t('Cancel booking') : t('Reject booking')}
              icon={reasonDialog?.mode === 'cancel' ? 'pi pi-ban' : 'pi pi-times'}
              className="p-button-danger"
              onClick={handleReasonSubmit}
              loading={processing}
            />
          </div>
        }
      >
        <label htmlFor="reason" className="block text-color-secondary mb-3">
          {reasonDialog?.mode === 'cancel'
            ? t('This booking is confirmed. Tell the client why it is cancelled (optional):')
            : t('Tell the client why this request is rejected (optional):')}
        </label>
        <InputTextarea
          id="reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          className="w-full"
          placeholder={t('e.g., Date no longer available')}
        />
      </Dialog>
    </div>
  );
}

function ProviderBookingDetails({
  booking,
  notify,
  onPaymentChange,
}: {
  booking: Booking;
  notify: (severity: 'success' | 'error', summary: string, detail?: string) => void;
  onPaymentChange: () => void;
}) {
  const total = Number(booking.total ?? 0);
  const subtotal = Number(booking.subtotal ?? 0);
  const discount = Number(booking.discount ?? 0);
  const deposit = Number(booking.depositAmount ?? 0);

  const displayName = clientDisplayName(booking);
  const displayEmail = booking.client?.email || booking.clientEmail || '';
  const displayPhone = booking.client?.phone || booking.clientPhone || '';

  // Older bookings only carry a single package; newer ones snapshot every add-on.
  const addons =
    booking.addons && booking.addons.length > 0
      ? booking.addons
      : booking.package
        ? [{ id: booking.package.id, name: booking.package.name, price: Number(booking.package.price) }]
        : [];

  return (
    <div>
      <div className="booking-dialog-hero">
        <div className="conversation-avatar" style={{ width: 72, height: 72, fontSize: '1.75rem' }}>
          {displayName.charAt(0).toUpperCase()}
        </div>
        <div className="booking-dialog-hero-info">
          {booking.bookingNumber && (
            <span className="booking-dialog-hero-number">#{booking.bookingNumber}</span>
          )}
          <h3 className="booking-dialog-hero-title">{displayName}</h3>
          <p className="booking-dialog-hero-sub">{booking.service?.name}</p>
        </div>
        <div className="booking-dialog-status">
          <Tag value={bookingStatusLabel(booking.status)} severity={bookingStatusSeverity(booking.status)} />
        </div>
      </div>

      <div className="booking-dialog-body">
        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-user" /> {t('Client')}
          </p>
          <div className="booking-dialog-info-grid">
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-envelope" /></div>
              <div>
                <span className="booking-dialog-info-label">{t('Email')}</span>
                <p className="booking-dialog-info-value" style={{ wordBreak: 'break-all', fontSize: '0.8125rem' }}>
                  {displayEmail || '—'}
                </p>
              </div>
            </div>
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-phone" /></div>
              <div>
                <span className="booking-dialog-info-label">{t('Phone')}</span>
                <p className="booking-dialog-info-value">{displayPhone || '—'}</p>
              </div>
            </div>
          </div>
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
                <p className="booking-dialog-info-value">
                  {formatDate(booking.eventDate, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
                  {booking.startTime && (
                    <span className="text-color-secondary font-normal text-sm ml-2">
                      {booking.startTime.slice(0, 5)}
                      {booking.endTime && `–${booking.endTime.slice(0, 5)}`}
                    </span>
                  )}
                </p>
              </div>
            </div>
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
                <span className="booking-dialog-info-label">{t('Source')}</span>
                <p className="booking-dialog-info-value">
                  {booking.source === 'saas' ? t('Added by you') : t('Marketplace')}
                </p>
              </div>
            </div>
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-clock" /></div>
              <div>
                <span className="booking-dialog-info-label">{t('Received')}</span>
                <p className="booking-dialog-info-value">{formatDate(booking.createdAt)}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-wallet" /> {t('Price')}
          </p>
          <div className="booking-dialog-price">
            {addons.length > 0 && (
              <>
                <div className="booking-dialog-price-row">
                  <span>{booking.service?.name ?? t('Service')}</span>
                  <span>{formatTND(subtotal - addons.reduce((sum, a) => sum + Number(a.price), 0))}</span>
                </div>
                {addons.map((addon) => (
                  <div key={addon.id} className="booking-dialog-price-row">
                    <span>+ {addon.name}</span>
                    <span>{formatTND(addon.price)}</span>
                  </div>
                ))}
              </>
            )}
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
                <span>{t('Deposit agreed')}</span>
                <span>{formatTND(deposit)}</span>
              </div>
            )}
            <div className="booking-dialog-price-row booking-dialog-price-row--total">
              <span>{t('Total')}</span>
              <span>{formatTND(total)}</span>
            </div>
          </div>
        </div>

        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-money-bill" /> {t('Payments')}
          </p>
          <BookingPayments
            bookingId={booking.id}
            bookingStatus={booking.status}
            notify={notify}
            onChange={onPaymentChange}
          />
        </div>

        {booking.status === BookingStatus.CANCELLED && booking.cancellationReason && (
          <div className="booking-dialog-alert">
            <span className="booking-dialog-alert-label">
              {t('Cancelled by')} {booking.cancelledBy ?? 'unknown'}
            </span>
            <p className="booking-dialog-alert-text">{booking.cancellationReason}</p>
          </div>
        )}

        {booking.notes && (
          <div className="booking-dialog-alert">
            <span className="booking-dialog-alert-label">{t('Notes')}</span>
            <p className="booking-dialog-alert-text">{booking.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}
