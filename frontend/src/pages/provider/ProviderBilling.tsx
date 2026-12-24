import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { Skeleton } from 'primereact/skeleton';
import { ProgressBar } from 'primereact/progressbar';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { billingApi, providerServicesApi } from '../../api/client';
import { BillingOverview, Service, SubscriptionPlan, VendorInvoice } from '../../types';
import { formatDate, formatTND, toLocalDateString } from '../../utils/format';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { t, tn } from '../../i18n';

const INVOICE_STATUS: Record<string, { label: string; severity: 'warning' | 'success' | 'secondary' }> = {
  pending: { label: t('To pay'), severity: 'warning' },
  paid: { label: t('Paid'), severity: 'success' },
  cancelled: { label: t('Cancelled'), severity: 'secondary' },
};

function planFeatures(plan: SubscriptionPlan): string[] {
  const features = [
    plan.maxServices == null
      ? t('Unlimited services')
      : tn('{{count}} service', '{{count}} services', plan.maxServices),
    plan.maxPhotosPerService == null
      ? t('Unlimited photos')
      : tn('{{count}} photo per service', '{{count}} photos per service', plan.maxPhotosPerService),
  ];
  if (plan.searchBoost >= 2) features.push(t('Top placement in search'));
  else if (plan.searchBoost === 1) features.push(t('Boosted in search'));
  else features.push(t('Standard search placement'));
  return features;
}

export default function ProviderBilling() {
  const toast = useRef<Toast>(null);
  const [overview, setOverview] = useState<BillingOverview | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);

  // Plan request
  const [planDialog, setPlanDialog] = useState<SubscriptionPlan | null>(null);
  const [months, setMonths] = useState(1);
  // Featured request
  const [featuredService, setFeaturedService] = useState<string | null>(null);
  const [featuredStart, setFeaturedStart] = useState<Date | null>(null);
  const [featuredWeeks, setFeaturedWeeks] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  // Invoice just created, shown with payment instructions
  const [createdInvoice, setCreatedInvoice] = useState<VendorInvoice | null>(null);

  const load = useCallback(async () => {
    try {
      const [overviewRes, servicesRes] = await Promise.all([
        billingApi.getOverview(),
        providerServicesApi.getAll(1, 100),
      ]);
      setOverview(overviewRes.data.data);
      setServices(servicesRes.data.data?.services || []);
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: apiErrorMessage(error, 'Failed to load billing'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const featurable = useMemo(
    () => services.filter((s) => s.status === 'approved' && s.isActive),
    [services],
  );

  const requestPlan = async () => {
    if (!planDialog) return;
    setSubmitting(true);
    try {
      const response = await billingApi.requestSubscription(planDialog.code, months);
      setPlanDialog(null);
      setCreatedInvoice(response.data.data.invoice);
      load();
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: apiErrorMessage(error, 'Could not create the invoice'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const requestFeatured = async () => {
    if (!featuredService || !featuredStart) {
      toast.current?.show({
        severity: 'warn',
        summary: t('Missing information'),
        detail: t('Choose a service and a start date'),
      });
      return;
    }
    setSubmitting(true);
    try {
      const response = await billingApi.requestFeatured(
        featuredService,
        toLocalDateString(featuredStart),
        featuredWeeks,
      );
      setCreatedInvoice(response.data.data.invoice);
      setFeaturedService(null);
      setFeaturedStart(null);
      setFeaturedWeeks(1);
      load();
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: apiErrorMessage(error, 'Could not create the invoice'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const cancelInvoice = (invoice: VendorInvoice) =>
    confirmDialog({
      header: t('Cancel invoice'),
      message: t('Cancel invoice {{number}} ({{description}})?', { number: invoice.number, description: invoice.description }),
      icon: 'pi pi-exclamation-triangle',
      accept: async () => {
        try {
          await billingApi.cancelInvoice(invoice.id);
          toast.current?.show({ severity: 'success', summary: t('Invoice cancelled') });
          load();
        } catch (error) {
          toast.current?.show({
            severity: 'error',
            summary: t('Error'),
            detail: apiErrorMessage(error, 'Could not cancel the invoice'),
          });
        }
      },
    });

  if (loading || !overview) {
    return (
      <div>
        <Skeleton height="140px" className="mb-3" style={{ borderRadius: 14 }} />
        <Skeleton height="320px" style={{ borderRadius: 14 }} />
      </div>
    );
  }

  const { plan, planExpiresAt, plans, usage, invoices, featured, monthOptions } = overview;
  const usagePercent =
    usage.maxServices == null ? 0 : Math.min(100, (usage.services / usage.maxServices) * 100);
  const pendingInvoices = invoices.filter((i) => i.status === 'pending');

  return (
    <div className="billing-page">
      <Toast ref={toast} />
      <ConfirmDialog />

      {/* Current plan */}
      <section className="dashboard-panel mb-3" aria-labelledby="current-plan-title">
        <div className="flex flex-column md:flex-row md:align-items-center md:justify-content-between gap-3">
          <div>
            <p className="billing-eyebrow">{t('Current plan')}</p>
            <h2 id="current-plan-title" className="text-2xl font-bold m-0">
              {plan.name}
            </h2>
            <p className="text-color-secondary m-0 mt-1">
              {planExpiresAt
                ? t('Active until {{date}}', { date: formatDate(planExpiresAt, { day: 'numeric', month: 'long', year: 'numeric' }) })
                : t('Free forever')}
            </p>
          </div>
          <div className="billing-usage">
            <span className="text-sm">
              {t('Services:')} <strong>{usage.services}</strong>
              {usage.maxServices != null ? ` ${t('of {{max}}', { max: usage.maxServices })}` : ` ${t('(unlimited)')}`}
            </span>
            {usage.maxServices != null && (
              <ProgressBar
                value={usagePercent}
                showValue={false}
                style={{ height: 6 }}
                color={usagePercent >= 100 ? '#d97706' : undefined}
                aria-label={t('{{used}} of {{max}} services used', { used: usage.services, max: usage.maxServices })}
              />
            )}
          </div>
        </div>
        {pendingInvoices.length > 0 && (
          <div className="billing-notice mt-3" role="status">
            <i className="pi pi-info-circle" aria-hidden="true" />
            <span>
              {tn('{{count}} invoice waiting for payment. Your purchase starts once our team confirms the payment.', '{{count}} invoices waiting for payment. Your purchase starts once our team confirms the payment.', pendingInvoices.length)}
            </span>
            <Button
              label={t('How to pay')}
              className="p-button-text p-button-sm"
              onClick={() => setCreatedInvoice(pendingInvoices[0])}
            />
          </div>
        )}
      </section>

      {/* Plans */}
      <section className="mb-3" aria-labelledby="plans-title">
        <h3 id="plans-title" className="billing-section-title">{t('Plans')}</h3>
        <div className="grid">
          {plans.map((p) => {
            const isCurrent = p.code === plan.code;
            const price = Number(p.priceMonthly);
            return (
              <div key={p.id} className="col-12 md:col-4">
                <div className={`billing-plan ${isCurrent ? 'is-current' : ''}`}>
                  <div className="flex align-items-center justify-content-between">
                    <h4 className="m-0 text-lg">{p.name}</h4>
                    {isCurrent && <Tag value={t('Current')} severity="success" />}
                  </div>
                  <p className="billing-plan-price">
                    {formatTND(price)}
                    <small> {t('/ month')}</small>
                  </p>
                  {p.description && <p className="text-color-secondary text-sm mt-0">{p.description}</p>}
                  <ul className="billing-plan-features">
                    {planFeatures(p).map((feature) => (
                      <li key={feature}>
                        <i className="pi pi-check" aria-hidden="true" /> {feature}
                      </li>
                    ))}
                  </ul>
                  {price > 0 && (
                    <Button
                      label={isCurrent ? t('Renew') : t('Choose {{plan}}', { plan: p.name })}
                      className={`w-full ${isCurrent ? 'p-button-outlined' : ''}`}
                      onClick={() => {
                        setMonths(monthOptions.includes(3) ? 3 : monthOptions[0]);
                        setPlanDialog(p);
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Featured placement */}
      <section className="dashboard-panel mb-3" aria-labelledby="featured-title">
        <h3 id="featured-title" className="billing-section-title mt-0">{t('Feature a service')}</h3>
        <p className="text-color-secondary mt-0">
          {t('Featured services appear on the home page and first in search results.')}{' '}
          {t('{{price}} per week.', { price: formatTND(featured.weeklyPrice) })}
        </p>
        {featurable.length === 0 ? (
          <p className="text-sm text-color-secondary m-0">
            {t('You need an approved, visible service to feature it.')}
          </p>
        ) : (
          <div className="grid formgrid align-items-end">
            <div className="col-12 md:col-5 field">
              <label htmlFor="feat-service" className="services-form-label">{t('Service')}</label>
              <Dropdown
                inputId="feat-service"
                value={featuredService}
                options={featurable.map((s) => ({ label: s.name, value: s.id }))}
                onChange={(e) => setFeaturedService(e.value)}
                placeholder={t('Choose a service')}
                className="w-full"
              />
            </div>
            <div className="col-6 md:col-3 field">
              <label htmlFor="feat-start" className="services-form-label">{t('Starting')}</label>
              <Calendar
                inputId="feat-start"
                value={featuredStart}
                onChange={(e) => setFeaturedStart((e.value as Date) ?? null)}
                minDate={new Date()}
                dateFormat="dd/mm/yy"
                showIcon
                className="w-full"
              />
            </div>
            <div className="col-6 md:col-2 field">
              <label htmlFor="feat-weeks" className="services-form-label">{t('Weeks')}</label>
              <Dropdown
                inputId="feat-weeks"
                value={featuredWeeks}
                options={Array.from({ length: featured.maxWeeks }, (_, i) => ({
                  label: `${i + 1}`,
                  value: i + 1,
                }))}
                onChange={(e) => setFeaturedWeeks(e.value)}
                className="w-full"
              />
            </div>
            <div className="col-12 md:col-2 field">
              <Button
                label={t('Request · {{price}}', { price: formatTND(featured.weeklyPrice * featuredWeeks) })}
                className="w-full"
                onClick={requestFeatured}
                loading={submitting}
              />
            </div>
          </div>
        )}
      </section>

      {/* Invoices */}
      <section className="dashboard-panel" aria-labelledby="invoices-title">
        <h3 id="invoices-title" className="billing-section-title mt-0">{t('Invoices')}</h3>
        <DataTable
          value={invoices}
          responsiveLayout="stack" breakpoint="767.98px"
          emptyMessage={t('No invoices yet.')}
          size="small"
        >
          <Column field="number" header={t('Invoice')} />
          <Column field="description" header={t('Description')} />
          <Column header={t('Amount')} body={(i: VendorInvoice) => formatTND(i.amount)} />
          <Column header={t('Date')} body={(i: VendorInvoice) => formatDate(i.createdAt)} />
          <Column
            header={t('Status')}
            body={(i: VendorInvoice) => (
              <Tag value={INVOICE_STATUS[i.status]?.label ?? i.status} severity={INVOICE_STATUS[i.status]?.severity} />
            )}
          />
          <Column
            body={(i: VendorInvoice) =>
              i.status === 'pending' && (
                <div className="flex gap-1 justify-content-end">
                  <Button label={t('How to pay')} className="p-button-text p-button-sm" onClick={() => setCreatedInvoice(i)} />
                  <Button label={t('Cancel')} className="p-button-text p-button-sm p-button-danger" onClick={() => cancelInvoice(i)} />
                </div>
              )
            }
          />
        </DataTable>
      </section>

      {/* Choose plan */}
      <Dialog
        header={planDialog ? t('{{plan}} plan', { plan: planDialog.name }) : ''}
        visible={planDialog !== null}
        onHide={() => setPlanDialog(null)}
        style={{ width: '420px' }}
        breakpoints={{ '480px': '95vw' }}
        footer={
          <div className="flex justify-content-end gap-2">
            <Button label={t('Cancel')} className="p-button-text" onClick={() => setPlanDialog(null)} />
            <Button label={t('Create invoice')} icon="pi pi-file" onClick={requestPlan} loading={submitting} />
          </div>
        }
      >
        {planDialog && (
          <div className="flex flex-column gap-3">
            <div>
              <label htmlFor="plan-months" className="services-form-label">{t('Duration')}</label>
              <Dropdown
                inputId="plan-months"
                value={months}
                options={monthOptions.map((m) => ({ label: tn('{{count}} month', '{{count}} months', m), value: m }))}
                onChange={(e) => setMonths(e.value)}
                className="w-full"
              />
            </div>
            <div className="flex justify-content-between font-semibold">
              <span>{t('Total')}</span>
              <span>{formatTND(Number(planDialog.priceMonthly) * months)}</span>
            </div>
            <p className="text-sm text-color-secondary m-0">
              {planDialog.code === plan.code
                ? t('Renewing adds this time to your current end date.')
                : t('The plan starts as soon as our team confirms your payment.')}
            </p>
          </div>
        )}
      </Dialog>

      {/* Invoice created / how to pay */}
      <Dialog
        header={createdInvoice ? t('Invoice {{number}}', { number: createdInvoice.number }) : ''}
        visible={createdInvoice !== null}
        onHide={() => setCreatedInvoice(null)}
        style={{ width: '480px' }}
        breakpoints={{ '520px': '95vw' }}
        footer={<Button label={t('Done')} onClick={() => setCreatedInvoice(null)} />}
      >
        {createdInvoice && (
          <div className="flex flex-column gap-3">
            <div className="billing-invoice-summary">
              <span>{createdInvoice.description}</span>
              <strong>{formatTND(createdInvoice.amount)}</strong>
            </div>
            <div>
              <p className="font-semibold mb-1 mt-0">{t('How to pay')}</p>
              <p className="billing-instructions m-0">{overview.paymentInstructions}</p>
            </div>
            <p className="text-sm text-color-secondary m-0">
              {t('Mention this number with your payment:')} <strong>{createdInvoice.number}</strong>.{' '}
              {t("It starts as soon as our team confirms it, and you'll get a notification.")}
            </p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
