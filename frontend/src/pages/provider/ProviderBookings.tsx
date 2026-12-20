import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { Dialog } from 'primereact/dialog';
import { TabView, TabPanel } from 'primereact/tabview';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputNumber } from 'primereact/inputnumber';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { Skeleton } from 'primereact/skeleton';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { providerBookingsApi, providerServicesApi } from '../../api/client';
import { Booking, BookingStatus, Service, ServicePackage } from '../../types';

interface ManualBookingForm {
  serviceId: string;
  packageId: string | null;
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
}

const emptyForm: ManualBookingForm = {
  serviceId: '',
  packageId: null,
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
};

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

type Severity = 'success' | 'info' | 'warning' | 'danger' | null;

export default function ProviderBookings() {
  const [searchParams] = useSearchParams();
  const toast = useRef<Toast>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectDialogVisible, setRejectDialogVisible] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [createVisible, setCreateVisible] = useState(false);
  const [createForm, setCreateForm] = useState<ManualBookingForm>(emptyForm);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    loadBookings();
    loadServices();
  }, []);

  useEffect(() => {
    const bookingId = searchParams.get('id');
    if (bookingId && bookings.length > 0) {
      const booking = bookings.find((b) => b.id === bookingId);
      if (booking) {
        setSelectedBooking(booking);
        setDetailsVisible(true);
      }
    }
  }, [searchParams, bookings]);

  const loadBookings = async () => {
    try {
      const response = await providerBookingsApi.getAll();
      setBookings(response.data.data?.bookings || []);
    } catch (error) {
      console.error('Failed to load bookings', error);
      toast.current?.show({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to load bookings',
      });
    } finally {
      setLoading(false);
    }
  };

  const loadServices = async () => {
    try {
      const response = await providerServicesApi.getAll(1, 100);
      setServices(response.data.data?.services || []);
    } catch (error) {
      console.error('Failed to load services', error);
    }
  };

  const openCreateDialog = () => {
    setCreateForm(emptyForm);
    setCreateVisible(true);
  };

  const selectedService = useMemo(
    () => services.find((s) => s.id === createForm.serviceId) || null,
    [services, createForm.serviceId],
  );

  useEffect(() => {
    if (selectedService && createForm.total == null) {
      setCreateForm((f) => ({ ...f, total: Number(selectedService.basePrice) }));
    }
  }, [selectedService]);

  const packageOptions = useMemo(
    () =>
      (selectedService?.packages || []).map((p: ServicePackage) => ({
        label: `${p.name} — ${Number(p.price).toLocaleString()} TND`,
        value: p.id,
      })),
    [selectedService],
  );

  const handleCreate = async () => {
    if (!createForm.serviceId) {
      toast.current?.show({ severity: 'warn', summary: 'Service required', detail: 'Pick a service for this booking' });
      return;
    }
    if (!createForm.eventDate) {
      toast.current?.show({ severity: 'warn', summary: 'Date required', detail: 'Pick the event date' });
      return;
    }
    if (!createForm.clientName.trim()) {
      toast.current?.show({ severity: 'warn', summary: 'Client name required', detail: 'Enter the client name' });
      return;
    }

    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        serviceId: createForm.serviceId,
        eventDate: createForm.eventDate.toISOString().slice(0, 10),
        clientName: createForm.clientName.trim(),
      };
      if (createForm.packageId) payload.packageId = createForm.packageId;
      if (createForm.clientEmail.trim()) payload.clientEmail = createForm.clientEmail.trim();
      if (createForm.clientPhone.trim()) payload.clientPhone = createForm.clientPhone.trim();
      if (createForm.startTime) payload.startTime = createForm.startTime;
      if (createForm.endTime) payload.endTime = createForm.endTime;
      if (createForm.guestCount != null) payload.guestCount = createForm.guestCount;
      if (createForm.total != null) payload.total = createForm.total;
      if (createForm.depositAmount != null) payload.depositAmount = createForm.depositAmount;
      if (createForm.notes.trim()) payload.notes = createForm.notes.trim();

      await providerBookingsApi.create(payload);
      toast.current?.show({
        severity: 'success',
        summary: 'Booking created',
        detail: 'The booking has been added to your calendar',
      });
      setCreateVisible(false);
      loadBookings();
    } catch (error: unknown) {
      const message =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to create booking';
      toast.current?.show({ severity: 'error', summary: 'Error', detail: message });
    } finally {
      setCreating(false);
    }
  };

  const handleConfirm = async (booking: Booking) => {
    setProcessing(true);
    try {
      await providerBookingsApi.confirm(booking.id);
      toast.current?.show({
        severity: 'success',
        summary: 'Confirmed',
        detail: 'Booking confirmed successfully',
      });
      loadBookings();
      setDetailsVisible(false);
    } catch {
      toast.current?.show({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to confirm booking',
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!selectedBooking) return;

    setProcessing(true);
    try {
      await providerBookingsApi.reject(selectedBooking.id, rejectReason);
      toast.current?.show({
        severity: 'info',
        summary: 'Rejected',
        detail: 'Booking rejected',
      });
      loadBookings();
      setRejectDialogVisible(false);
      setDetailsVisible(false);
      setRejectReason('');
    } catch {
      toast.current?.show({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to reject booking',
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleComplete = (booking: Booking) => {
    confirmDialog({
      message: 'Mark this booking as completed?',
      header: 'Complete booking',
      icon: 'pi pi-check-circle',
      accept: async () => {
        try {
          await providerBookingsApi.complete(booking.id);
          toast.current?.show({
            severity: 'success',
            summary: 'Completed',
            detail: 'Booking marked as completed',
          });
          loadBookings();
        } catch {
          toast.current?.show({
            severity: 'error',
            summary: 'Error',
            detail: 'Failed to complete booking',
          });
        }
      },
    });
  };

  const getStatusSeverity = (status: string): Severity => {
    switch (status) {
      case 'confirmed':
        return 'success';
      case 'pending':
        return 'warning';
      case 'completed':
        return 'info';
      case 'cancelled':
      case 'rejected':
        return 'danger';
      default:
        return null;
    }
  };

  const filterBookings = (status: string | null) =>
    status === null ? bookings : bookings.filter((b) => b.status === status);

  const counts = {
    all: bookings.length,
    pending: filterBookings(BookingStatus.PENDING).length,
    confirmed: filterBookings(BookingStatus.CONFIRMED).length,
    completed: filterBookings(BookingStatus.COMPLETED).length,
  };

  const clientTemplate = (rowData: Booking) => {
    const name = rowData.client
      ? `${rowData.client.firstName ?? ''} ${rowData.client.lastName ?? ''}`.trim()
      : rowData.clientName?.trim() || '';
    const contact = rowData.client?.email || rowData.clientEmail || rowData.clientPhone || '';
    const initial = (name || 'U').charAt(0).toUpperCase();
    return (
      <div className="booking-service-cell">
        <div className="conversation-avatar" style={{ width: 36, height: 36, fontSize: '0.85rem' }}>
          {initial}
        </div>
        <div className="booking-service-info">
          <span className="booking-service-name" style={{ cursor: 'default' }}>
            {name || 'Guest'}
          </span>
          <span className="booking-service-meta">{contact}</span>
        </div>
      </div>
    );
  };

  const actionsTemplate = (rowData: Booking) => (
    <div className="flex gap-2">
      <Button
        icon="pi pi-eye"
        className="p-button-rounded p-button-text"
        tooltip="View details"
        tooltipOptions={{ position: 'top' }}
        onClick={() => {
          setSelectedBooking(rowData);
          setDetailsVisible(true);
        }}
      />
      {rowData.status === BookingStatus.PENDING && (
        <>
          <Button
            icon="pi pi-check"
            className="p-button-rounded p-button-text p-button-success"
            tooltip="Confirm"
            tooltipOptions={{ position: 'top' }}
            onClick={() => handleConfirm(rowData)}
          />
          <Button
            icon="pi pi-times"
            className="p-button-rounded p-button-text p-button-danger"
            tooltip="Reject"
            tooltipOptions={{ position: 'top' }}
            onClick={() => {
              setSelectedBooking(rowData);
              setRejectDialogVisible(true);
            }}
          />
        </>
      )}
      {rowData.status === BookingStatus.CONFIRMED && (
        <Button
          icon="pi pi-check-circle"
          className="p-button-rounded p-button-text"
          tooltip="Mark as completed"
          tooltipOptions={{ position: 'top' }}
          onClick={() => handleComplete(rowData)}
        />
      )}
    </div>
  );

  const BookingsTable = ({ data }: { data: Booking[] }) => {
    if (data.length === 0) {
      return (
        <div className="dashboard-empty">
          <div className="dashboard-empty-icon">
            <i className="pi pi-calendar" />
          </div>
          <p>No bookings in this view.</p>
        </div>
      );
    }
    return (
      <DataTable value={data} responsiveLayout="scroll" paginator rows={10}>
        <Column header="Client" body={clientTemplate} />
        <Column field="service.name" header="Service" />
        <Column
          field="eventDate"
          header="Event Date"
          body={(row) => new Date(row.eventDate).toLocaleDateString()}
          sortable
        />
        <Column
          field="total"
          header="Total"
          body={(row) => (
            <span className="font-semibold">
              {Number(row.total ?? 0).toLocaleString()} TND
            </span>
          )}
          sortable
        />
        <Column
          field="status"
          header="Status"
          body={(row) => (
            <Tag value={row.status} severity={getStatusSeverity(row.status) ?? undefined} />
          )}
        />
        <Column body={actionsTemplate} style={{ width: '150px' }} />
      </DataTable>
    );
  };

  if (loading) {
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

      <div className="flex align-items-center justify-content-between mb-4">
        <h2 className="text-2xl font-bold m-0">Bookings</h2>
        <Button
          label="New booking"
          icon="pi pi-plus"
          onClick={openCreateDialog}
        />
      </div>

      <div className="dashboard-panel">
        <TabView>
          <TabPanel header={`All (${counts.all})`}>
            <BookingsTable data={filterBookings(null)} />
          </TabPanel>
          <TabPanel header={`Pending (${counts.pending})`}>
            <BookingsTable data={filterBookings(BookingStatus.PENDING)} />
          </TabPanel>
          <TabPanel header={`Confirmed (${counts.confirmed})`}>
            <BookingsTable data={filterBookings(BookingStatus.CONFIRMED)} />
          </TabPanel>
          <TabPanel header={`Completed (${counts.completed})`}>
            <BookingsTable data={filterBookings(BookingStatus.COMPLETED)} />
          </TabPanel>
        </TabView>
      </div>

      {/* Booking Details Dialog */}
      <Dialog
        header="Booking details"
        visible={detailsVisible}
        onHide={() => setDetailsVisible(false)}
        style={{ width: '600px' }}
        className="booking-dialog"
        footer={
          selectedBooking?.status === BookingStatus.PENDING && (
            <div className="flex justify-content-end gap-2">
              <Button
                label="Reject"
                icon="pi pi-times"
                className="p-button-danger p-button-outlined"
                onClick={() => setRejectDialogVisible(true)}
              />
              <Button
                label="Confirm booking"
                icon="pi pi-check"
                onClick={() => handleConfirm(selectedBooking)}
                loading={processing}
              />
            </div>
          )
        }
      >
        {selectedBooking && (
          <ProviderBookingDetails
            booking={selectedBooking}
            statusSeverity={getStatusSeverity(selectedBooking.status)}
          />
        )}
      </Dialog>

      {/* Create Booking Dialog */}
      <Dialog
        header="New booking"
        visible={createVisible}
        onHide={() => setCreateVisible(false)}
        style={{ width: '640px' }}
        className="booking-dialog"
        footer={
          <div className="flex justify-content-end gap-2">
            <Button
              label="Cancel"
              className="p-button-text"
              onClick={() => setCreateVisible(false)}
            />
            <Button
              label="Create booking"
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
              <label className="services-form-label">Service *</label>
              <Dropdown
                value={createForm.serviceId}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, serviceId: e.value, packageId: null }))
                }
                options={services.map((s) => ({ label: s.name, value: s.id }))}
                placeholder="Select a service"
                className="w-full"
                filter
              />
            </div>
          </div>

          {packageOptions.length > 0 && (
            <div className="col-12">
              <div className="field">
                <label className="services-form-label">Package (optional)</label>
                <Dropdown
                  value={createForm.packageId}
                  onChange={(e) => setCreateForm((f) => ({ ...f, packageId: e.value }))}
                  options={packageOptions}
                  placeholder="No add-on"
                  className="w-full"
                  showClear
                />
              </div>
            </div>
          )}

          <div className="col-12 md:col-6">
            <div className="field">
              <label className="services-form-label">Client name *</label>
              <InputText
                value={createForm.clientName}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, clientName: e.target.value }))
                }
                placeholder="e.g., Sarah Ben Ali"
                className="w-full"
              />
            </div>
          </div>
          <div className="col-12 md:col-6">
            <div className="field">
              <label className="services-form-label">Client phone</label>
              <InputText
                value={createForm.clientPhone}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, clientPhone: e.target.value }))
                }
                placeholder="+216 ..."
                className="w-full"
              />
            </div>
          </div>
          <div className="col-12">
            <div className="field">
              <label className="services-form-label">Client email</label>
              <InputText
                value={createForm.clientEmail}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, clientEmail: e.target.value }))
                }
                placeholder="client@example.com"
                className="w-full"
              />
            </div>
          </div>

          <div className="col-12 md:col-6">
            <div className="field">
              <label className="services-form-label">Event date *</label>
              <Calendar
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
              <label className="services-form-label">Start time</label>
              <Calendar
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
              <label className="services-form-label">End time</label>
              <Calendar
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
              <label className="services-form-label">Guests</label>
              <InputNumber
                value={createForm.guestCount}
                onValueChange={(e) =>
                  setCreateForm((f) => ({ ...f, guestCount: e.value ?? null }))
                }
                min={1}
                className="w-full"
              />
            </div>
          </div>
          <div className="col-12 md:col-4">
            <div className="field">
              <label className="services-form-label">Total price (TND)</label>
              <InputNumber
                value={createForm.total}
                onValueChange={(e) =>
                  setCreateForm((f) => ({ ...f, total: e.value ?? null }))
                }
                min={0}
                mode="decimal"
                className="w-full"
                placeholder={
                  selectedService
                    ? `Base: ${Number(selectedService.basePrice).toLocaleString()}`
                    : undefined
                }
              />
            </div>
          </div>
          <div className="col-12 md:col-4">
            <div className="field">
              <label className="services-form-label">Deposit (TND)</label>
              <InputNumber
                value={createForm.depositAmount}
                onValueChange={(e) =>
                  setCreateForm((f) => ({ ...f, depositAmount: e.value ?? null }))
                }
                min={0}
                className="w-full"
              />
            </div>
          </div>

          <div className="col-12">
            <div className="field">
              <label className="services-form-label">Notes</label>
              <InputTextarea
                value={createForm.notes}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, notes: e.target.value }))
                }
                rows={3}
                className="w-full"
                placeholder="Internal notes about this booking..."
              />
            </div>
          </div>
        </div>
      </Dialog>

      {/* Reject Dialog */}
      <Dialog
        header="Reject booking"
        visible={rejectDialogVisible}
        onHide={() => setRejectDialogVisible(false)}
        style={{ width: '420px' }}
        footer={
          <div className="flex justify-content-end gap-2">
            <Button
              label="Cancel"
              className="p-button-text"
              onClick={() => setRejectDialogVisible(false)}
            />
            <Button
              label="Reject booking"
              icon="pi pi-times"
              className="p-button-danger"
              onClick={handleReject}
              loading={processing}
            />
          </div>
        }
      >
        <p className="text-color-secondary mb-3">
          Please provide a reason for rejecting this booking (optional):
        </p>
        <InputTextarea
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          rows={3}
          className="w-full"
          placeholder="e.g., Date not available, service fully booked..."
        />
      </Dialog>
    </div>
  );
}

function ProviderBookingDetails({
  booking,
  statusSeverity,
}: {
  booking: Booking;
  statusSeverity: Severity;
}) {
  const total = Number(booking.total ?? 0);
  const subtotal = Number(booking.subtotal ?? 0);
  const discount = Number(booking.discount ?? 0);
  const deposit = Number(booking.depositAmount ?? 0);

  const displayName = booking.client
    ? `${booking.client.firstName ?? ''} ${booking.client.lastName ?? ''}`.trim()
    : booking.clientName?.trim() || '';
  const displayEmail = booking.client?.email || booking.clientEmail || '';
  const displayPhone = booking.client?.phone || booking.clientPhone || '';
  const initial = (displayName || 'U').charAt(0).toUpperCase();

  return (
    <div>
      <div className="booking-dialog-hero">
        <div className="conversation-avatar" style={{ width: 72, height: 72, fontSize: '1.75rem' }}>
          {initial}
        </div>
        <div className="booking-dialog-hero-info">
          {booking.bookingNumber && (
            <span className="booking-dialog-hero-number">#{booking.bookingNumber}</span>
          )}
          <h3 className="booking-dialog-hero-title">
            {displayName || 'Guest'}
          </h3>
          <p className="booking-dialog-hero-sub">{booking.service?.name}</p>
        </div>
        <div className="booking-dialog-status">
          <Tag value={booking.status} severity={statusSeverity ?? undefined} />
        </div>
      </div>

      <div className="booking-dialog-body">
        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-user" /> Client
          </p>
          <div className="booking-dialog-info-grid">
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-envelope" /></div>
              <div>
                <span className="booking-dialog-info-label">Email</span>
                <p className="booking-dialog-info-value" style={{ wordBreak: 'break-all', fontSize: '0.8125rem' }}>
                  {displayEmail || '—'}
                </p>
              </div>
            </div>
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-phone" /></div>
              <div>
                <span className="booking-dialog-info-label">Phone</span>
                <p className="booking-dialog-info-value">{displayPhone || '—'}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-calendar" /> Event
          </p>
          <div className="booking-dialog-info-grid">
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-calendar" /></div>
              <div>
                <span className="booking-dialog-info-label">Event date</span>
                <p className="booking-dialog-info-value">
                  {new Date(booking.eventDate).toLocaleDateString()}
                </p>
              </div>
            </div>
            {typeof booking.guestCount === 'number' && (
              <div className="booking-dialog-info">
                <div className="booking-dialog-info-icon"><i className="pi pi-users" /></div>
                <div>
                  <span className="booking-dialog-info-label">Guests</span>
                  <p className="booking-dialog-info-value">{booking.guestCount}</p>
                </div>
              </div>
            )}
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-tag" /></div>
              <div>
                <span className="booking-dialog-info-label">Source</span>
                <p className="booking-dialog-info-value">{booking.source || 'Marketplace'}</p>
              </div>
            </div>
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-clock" /></div>
              <div>
                <span className="booking-dialog-info-label">Received</span>
                <p className="booking-dialog-info-value">
                  {new Date(booking.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>
        </div>

        {booking.package && (
          <div className="booking-dialog-section">
            <p className="booking-dialog-section-title">
              <i className="pi pi-box" /> Package
            </p>
            <div className="booking-dialog-info">
              <div className="booking-dialog-info-icon"><i className="pi pi-star" /></div>
              <div style={{ flex: 1 }}>
                <span className="booking-dialog-info-label">Selected add-on</span>
                <p className="booking-dialog-info-value">
                  {booking.package.name}
                  {typeof booking.package.price !== 'undefined' && (
                    <span className="text-color-secondary font-normal text-sm ml-2">
                      +{Number(booking.package.price).toLocaleString()} TND
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="booking-dialog-section">
          <p className="booking-dialog-section-title">
            <i className="pi pi-wallet" /> Payment summary
          </p>
          <div className="booking-dialog-price">
            <div className="booking-dialog-price-row">
              <span>Subtotal</span>
              <span>{subtotal.toLocaleString()} TND</span>
            </div>
            {discount > 0 && (
              <div className="booking-dialog-price-row booking-dialog-price-row--discount">
                <span>Discount</span>
                <span>− {discount.toLocaleString()} TND</span>
              </div>
            )}
            {deposit > 0 && !booking.fullyPaid && (
              <div className="booking-dialog-price-row">
                <span>Deposit {booking.depositPaid ? '(paid)' : '(due)'}</span>
                <span>{deposit.toLocaleString()} TND</span>
              </div>
            )}
            <div className="booking-dialog-price-row booking-dialog-price-row--total">
              <span>Total</span>
              <span>{total.toLocaleString()} TND</span>
            </div>
          </div>
        </div>

        {booking.notes && (
          <div className="booking-dialog-alert">
            <span className="booking-dialog-alert-label">Client notes</span>
            <p className="booking-dialog-alert-text">{booking.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}
