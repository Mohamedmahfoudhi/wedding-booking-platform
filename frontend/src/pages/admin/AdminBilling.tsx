import { useCallback, useEffect, useRef, useState } from 'react';
import { TabView, TabPanel } from 'primereact/tabview';
import { DataTable, DataTablePageEvent } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputSwitch } from 'primereact/inputswitch';
import { Calendar } from 'primereact/calendar';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { adminBillingApi } from '../../api/client';
import { BillingSettings, SubscriptionPlan, VendorInvoice } from '../../types';
import { formatDate, formatTND, toLocalDateString } from '../../utils/format';
import { apiErrorMessage } from '../../utils/bookingStatus';

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { label: 'To be paid', value: 'pending' },
  { label: 'Paid', value: 'paid' },
  { label: 'Cancelled', value: 'cancelled' },
  { label: 'All', value: '' },
];

const STATUS_TAG: Record<string, { label: string; severity: 'warning' | 'success' | 'secondary' }> = {
  pending: { label: 'To be paid', severity: 'warning' },
  paid: { label: 'Paid', severity: 'success' },
  cancelled: { label: 'Cancelled', severity: 'secondary' },
};

const METHOD_OPTIONS = [
  { label: 'Bank transfer', value: 'bank_transfer' },
  { label: 'Cash', value: 'cash' },
  { label: 'Cheque', value: 'cheque' },
  { label: 'Card (terminal)', value: 'card_terminal' },
];

interface Summary {
  revenueThisMonth: number;
  pendingInvoices: number;
  pendingAmount: number;
  activeSubscriptions: Record<string, number>;
}

export default function AdminBilling() {
  const toast = useRef<Toast>(null);
  const [summary, setSummary] = useState<Summary | null>(null);

  // Invoices
  const [status, setStatus] = useState('pending');
  const [invoices, setInvoices] = useState<VendorInvoice[]>([]);
  const [total, setTotal] = useState(0);
  const [first, setFirst] = useState(0);
  const [loading, setLoading] = useState(true);
  const [payTarget, setPayTarget] = useState<VendorInvoice | null>(null);
  const [payForm, setPayForm] = useState({ method: 'bank_transfer', reference: '', paidAt: new Date() });
  const [saving, setSaving] = useState(false);

  // Plans & settings
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [settings, setSettings] = useState<BillingSettings | null>(null);

  const notifyError = (error: unknown, fallback: string) =>
    toast.current?.show({ severity: 'error', summary: 'Error', detail: apiErrorMessage(error, fallback) });

  const loadSummary = useCallback(async () => {
    try {
      const response = await adminBillingApi.getSummary();
      setSummary(response.data.data);
    } catch (error) {
      console.error('Failed to load billing summary', error);
    }
  }, []);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const response = await adminBillingApi.getInvoices(status, first / PAGE_SIZE + 1, PAGE_SIZE);
      setInvoices(response.data.data?.invoices || []);
      setTotal(response.data.data?.meta?.total ?? 0);
    } catch (error) {
      notifyError(error, 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  }, [status, first]);

  const loadPlansAndSettings = useCallback(async () => {
    try {
      const [plansRes, settingsRes] = await Promise.all([
        adminBillingApi.getPlans(),
        adminBillingApi.getSettings(),
      ]);
      setPlans(plansRes.data.data?.plans || []);
      setSettings(settingsRes.data.data?.settings ?? null);
    } catch (error) {
      notifyError(error, 'Failed to load plans');
    }
  }, []);

  useEffect(() => {
    loadSummary();
    loadPlansAndSettings();
  }, [loadSummary, loadPlansAndSettings]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const openMarkPaid = (invoice: VendorInvoice) => {
    setPayForm({ method: 'bank_transfer', reference: '', paidAt: new Date() });
    setPayTarget(invoice);
  };

  const markPaid = async () => {
    if (!payTarget) return;
    setSaving(true);
    try {
      await adminBillingApi.markPaid(payTarget.id, {
        method: payForm.method,
        reference: payForm.reference.trim() || undefined,
        paidAt: toLocalDateString(payForm.paidAt),
      });
      toast.current?.show({
        severity: 'success',
        summary: 'Marked as paid',
        detail: `${payTarget.number} is paid and the vendor has been notified.`,
      });
      setPayTarget(null);
      loadInvoices();
      loadSummary();
    } catch (error) {
      notifyError(error, 'Could not mark the invoice as paid');
    } finally {
      setSaving(false);
    }
  };

  const cancelInvoice = (invoice: VendorInvoice) =>
    confirmDialog({
      header: 'Cancel invoice',
      message: `Cancel ${invoice.number} for ${invoice.provider?.businessName ?? 'this vendor'}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        try {
          await adminBillingApi.cancelInvoice(invoice.id);
          toast.current?.show({ severity: 'success', summary: 'Invoice cancelled' });
          loadInvoices();
          loadSummary();
        } catch (error) {
          notifyError(error, 'Could not cancel the invoice');
        }
      },
    });

  const updatePlanField = (code: string, field: keyof SubscriptionPlan, value: unknown) =>
    setPlans((prev) => prev.map((p) => (p.code === code ? { ...p, [field]: value } : p)));

  const savePlan = async (plan: SubscriptionPlan) => {
    try {
      await adminBillingApi.updatePlan(plan.code, {
        name: plan.name,
        priceMonthly: Number(plan.priceMonthly),
        maxServices: plan.maxServices,
        maxPhotosPerService: plan.maxPhotosPerService,
        searchBoost: plan.searchBoost,
        isActive: plan.isActive,
      });
      toast.current?.show({ severity: 'success', summary: 'Plan saved', detail: plan.name });
      loadPlansAndSettings();
    } catch (error) {
      notifyError(error, 'Could not save the plan');
    }
  };

  const saveSettings = async () => {
    if (!settings) return;
    try {
      await adminBillingApi.updateSettings({
        featuredWeeklyPrice: Number(settings.featuredWeeklyPrice),
        featuredSlots: Number(settings.featuredSlots),
        paymentInstructions: settings.paymentInstructions,
      });
      toast.current?.show({ severity: 'success', summary: 'Settings saved' });
    } catch (error) {
      notifyError(error, 'Could not save settings');
    }
  };

  const activePlansText = summary
    ? Object.entries(summary.activeSubscriptions)
        .map(([code, count]) => `${count} ${plans.find((p) => p.code === code)?.name ?? code}`)
        .join(' · ') || 'None yet'
    : '–';

  return (
    <div>
      <Toast ref={toast} />
      <ConfirmDialog />

      <div className="grid mb-2">
        <div className="col-12 md:col-4">
          <div className="dashboard-stat">
            <div className="dashboard-stat-icon dashboard-stat-icon--green"><i className="pi pi-wallet" /></div>
            <div>
              <p className="dashboard-stat-label">Vendor revenue this month</p>
              <p className="dashboard-stat-value">{summary ? formatTND(summary.revenueThisMonth) : '–'}</p>
            </div>
          </div>
        </div>
        <div className="col-12 md:col-4">
          <div className="dashboard-stat">
            <div className="dashboard-stat-icon dashboard-stat-icon--amber"><i className="pi pi-clock" /></div>
            <div>
              <p className="dashboard-stat-label">Invoices to be paid</p>
              <p className="dashboard-stat-value">
                {summary ? `${summary.pendingInvoices} · ${formatTND(summary.pendingAmount)}` : '–'}
              </p>
            </div>
          </div>
        </div>
        <div className="col-12 md:col-4">
          <div className="dashboard-stat">
            <div className="dashboard-stat-icon dashboard-stat-icon--blue"><i className="pi pi-star" /></div>
            <div>
              <p className="dashboard-stat-label">Active paid plans</p>
              <p className="dashboard-stat-value text-lg">{activePlansText}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="dashboard-panel">
        <TabView>
          <TabPanel header="Invoices">
            <div className="flex justify-content-between align-items-center mb-3 gap-2">
              <Dropdown
                value={status}
                options={STATUS_OPTIONS}
                onChange={(e) => {
                  setStatus(e.value);
                  setFirst(0);
                }}
                aria-label="Filter invoices by status"
              />
              <span className="text-sm text-color-secondary">
                {status === 'pending' ? 'Oldest first' : 'Newest first'}
              </span>
            </div>
            <DataTable
              value={invoices}
              lazy
              paginator
              first={first}
              rows={PAGE_SIZE}
              totalRecords={total}
              onPage={(e: DataTablePageEvent) => setFirst(e.first)}
              loading={loading}
              responsiveLayout="scroll"
              emptyMessage={status === 'pending' ? 'No invoices waiting for payment.' : 'No invoices.'}
            >
              <Column field="number" header="Invoice" />
              <Column header="Vendor" body={(i: VendorInvoice) => i.provider?.businessName ?? '—'} />
              <Column field="description" header="Description" />
              <Column header="Amount" body={(i: VendorInvoice) => <strong>{formatTND(i.amount)}</strong>} />
              <Column header="Created" body={(i: VendorInvoice) => formatDate(i.createdAt)} />
              <Column
                header="Status"
                body={(i: VendorInvoice) => (
                  <div className="flex flex-column gap-1">
                    <Tag value={STATUS_TAG[i.status]?.label ?? i.status} severity={STATUS_TAG[i.status]?.severity} />
                    {i.paidAt && (
                      <span className="text-xs text-color-secondary">
                        {formatDate(i.paidAt)}
                        {i.paymentReference && ` · ${i.paymentReference}`}
                      </span>
                    )}
                  </div>
                )}
              />
              <Column
                body={(i: VendorInvoice) =>
                  i.status === 'pending' && (
                    <div className="flex gap-1 justify-content-end">
                      <Button label="Mark paid" icon="pi pi-check" className="p-button-sm" onClick={() => openMarkPaid(i)} />
                      <Button
                        icon="pi pi-times"
                        className="p-button-sm p-button-text p-button-danger"
                        aria-label="Cancel invoice"
                        tooltip="Cancel invoice"
                        tooltipOptions={{ position: 'left' }}
                        onClick={() => cancelInvoice(i)}
                      />
                    </div>
                  )
                }
              />
            </DataTable>
          </TabPanel>

          <TabPanel header="Plans">
            <p className="text-sm text-color-secondary mt-0">
              Leave a limit empty for unlimited. Changes apply to everyone on the plan right away.
              Search boost: 0 = normal, higher = listed earlier in default search.
            </p>
            <DataTable value={plans} dataKey="code" responsiveLayout="scroll">
              <Column
                header="Name"
                body={(p: SubscriptionPlan) => (
                  <InputText
                    value={p.name}
                    onChange={(e) => updatePlanField(p.code, 'name', e.target.value)}
                    aria-label={`${p.code} plan name`}
                    className="w-8rem"
                  />
                )}
              />
              <Column
                header="Price / month (TND)"
                body={(p: SubscriptionPlan) => (
                  <InputNumber
                    value={Number(p.priceMonthly)}
                    onValueChange={(e) => updatePlanField(p.code, 'priceMonthly', e.value ?? 0)}
                    min={0}
                    maxFractionDigits={3}
                    inputClassName="w-6rem"
                    aria-label={`${p.name} price per month`}
                  />
                )}
              />
              <Column
                header="Services"
                body={(p: SubscriptionPlan) => (
                  <InputNumber
                    value={p.maxServices}
                    onValueChange={(e) => updatePlanField(p.code, 'maxServices', e.value ?? null)}
                    min={1}
                    placeholder="Unlimited"
                    inputClassName="w-6rem"
                    aria-label={`${p.name} maximum services`}
                  />
                )}
              />
              <Column
                header="Photos / service"
                body={(p: SubscriptionPlan) => (
                  <InputNumber
                    value={p.maxPhotosPerService}
                    onValueChange={(e) => updatePlanField(p.code, 'maxPhotosPerService', e.value ?? null)}
                    min={1}
                    placeholder="Unlimited"
                    inputClassName="w-6rem"
                    aria-label={`${p.name} maximum photos per service`}
                  />
                )}
              />
              <Column
                header="Search boost"
                body={(p: SubscriptionPlan) => (
                  <InputNumber
                    value={p.searchBoost}
                    onValueChange={(e) => updatePlanField(p.code, 'searchBoost', e.value ?? 0)}
                    min={0}
                    max={10}
                    inputClassName="w-4rem"
                    aria-label={`${p.name} search boost`}
                  />
                )}
              />
              <Column
                header="On sale"
                body={(p: SubscriptionPlan) => (
                  <InputSwitch
                    checked={p.isActive}
                    disabled={p.code === 'free'}
                    onChange={(e) => updatePlanField(p.code, 'isActive', e.value)}
                    aria-label={`${p.name} on sale`}
                  />
                )}
              />
              <Column body={(p: SubscriptionPlan) => <Button label="Save" className="p-button-sm" onClick={() => savePlan(p)} />} />
            </DataTable>
          </TabPanel>

          <TabPanel header="Settings">
            {settings && (
              <div className="grid formgrid" style={{ maxWidth: 640 }}>
                <div className="col-12 md:col-6 field">
                  <label htmlFor="weekly-price" className="services-form-label">Featured placement, price per week (TND)</label>
                  <InputNumber
                    inputId="weekly-price"
                    value={Number(settings.featuredWeeklyPrice)}
                    onValueChange={(e) => setSettings((s) => (s ? { ...s, featuredWeeklyPrice: e.value ?? 0 } : s))}
                    min={0}
                    maxFractionDigits={3}
                    className="w-full"
                  />
                </div>
                <div className="col-12 md:col-6 field">
                  <label htmlFor="slots" className="services-form-label">Featured slots at the same time</label>
                  <InputNumber
                    inputId="slots"
                    value={Number(settings.featuredSlots)}
                    onValueChange={(e) => setSettings((s) => (s ? { ...s, featuredSlots: e.value ?? 1 } : s))}
                    min={1}
                    max={50}
                    showButtons
                    className="w-full"
                  />
                </div>
                <div className="col-12 field">
                  <label htmlFor="instructions" className="services-form-label">Payment instructions shown to vendors</label>
                  <InputTextarea
                    id="instructions"
                    value={settings.paymentInstructions}
                    onChange={(e) => setSettings((s) => (s ? { ...s, paymentInstructions: e.target.value } : s))}
                    rows={5}
                    className="w-full"
                    placeholder="Bank, RIB, and where to pay in cash"
                  />
                </div>
                <div className="col-12">
                  <Button label="Save settings" icon="pi pi-check" onClick={saveSettings} />
                </div>
              </div>
            )}
          </TabPanel>
        </TabView>
      </div>

      <Dialog
        header={payTarget ? `Mark ${payTarget.number} as paid` : ''}
        visible={payTarget !== null}
        onHide={() => setPayTarget(null)}
        style={{ width: '440px' }}
        breakpoints={{ '480px': '95vw' }}
        footer={
          <div className="flex justify-content-end gap-2">
            <Button label="Back" className="p-button-text" onClick={() => setPayTarget(null)} />
            <Button label="Confirm payment" icon="pi pi-check" onClick={markPaid} loading={saving} />
          </div>
        }
      >
        {payTarget && (
          <div className="flex flex-column gap-3">
            <div className="billing-invoice-summary">
              <span>
                {payTarget.provider?.businessName}
                <br />
                <small className="text-color-secondary">{payTarget.description}</small>
              </span>
              <strong>{formatTND(payTarget.amount)}</strong>
            </div>
            <div>
              <label htmlFor="pay-method" className="services-form-label">Paid by</label>
              <Dropdown
                inputId="pay-method"
                value={payForm.method}
                options={METHOD_OPTIONS}
                onChange={(e) => setPayForm((f) => ({ ...f, method: e.value }))}
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="pay-ref" className="services-form-label">Reference</label>
              <InputText
                id="pay-ref"
                value={payForm.reference}
                onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))}
                placeholder="Transfer or receipt reference"
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="pay-date" className="services-form-label">Received on</label>
              <Calendar
                inputId="pay-date"
                value={payForm.paidAt}
                onChange={(e) => setPayForm((f) => ({ ...f, paidAt: (e.value as Date) ?? new Date() }))}
                maxDate={new Date()}
                dateFormat="dd/mm/yy"
                showIcon
                className="w-full"
              />
            </div>
            <p className="text-sm text-color-secondary m-0">
              {payTarget.kind === 'subscription'
                ? 'The plan is activated (or extended) immediately and the vendor is notified.'
                : `The service is featured from ${payTarget.startsOn} to ${payTarget.endsOn}.`}
            </p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
