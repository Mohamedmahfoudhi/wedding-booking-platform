import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Checkbox } from 'primereact/checkbox';
import { InputTextarea } from 'primereact/inputtextarea';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { Card } from 'primereact/card';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Skeleton } from 'primereact/skeleton';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { adminApi } from '../../api/client';
import { ProviderProfile } from '../../types';
import { localeTag, t, tn } from '../../i18n';

export default function AdminProviders() {
  const toast = useRef<Toast>(null);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalRecords, setTotalRecords] = useState(0);
  const [globalFilter, setGlobalFilter] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<ProviderProfile | null>(null);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [first, setFirst] = useState(0);
  const [rows] = useState(10);
  const [searchParams] = useSearchParams();
  const [onlyUnverified, setOnlyUnverified] = useState(searchParams.get('verified') === 'false');
  const [verifyTarget, setVerifyTarget] = useState<ProviderProfile | null>(null);
  const [checklist, setChecklist] = useState({ identity: false, businessRegistration: false, portfolio: false, phone: false });
  const [verifyNote, setVerifyNote] = useState('');

  useEffect(() => {
    loadProviders();
  }, [first, onlyUnverified]);

  const loadProviders = async () => {
    setLoading(true);
    try {
      const response = await adminApi.getProviders(
        first / rows + 1,
        rows,
        onlyUnverified ? false : undefined,
        globalFilter || undefined
      );
      setProviders(response.data.data.providers || []);
      setTotalRecords(response.data.data.meta?.total || 0);
    } catch (error) {
      console.error('Failed to load providers', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = () => {
    setFirst(0);
    loadProviders();
  };

  const handleVerify = (provider: ProviderProfile) => {
    const saved = provider.verificationChecklist ?? {};
    setChecklist({
      identity: !!saved.identity,
      businessRegistration: !!saved.businessRegistration,
      portfolio: !!saved.portfolio,
      phone: !!saved.phone,
    });
    setVerifyNote(provider.verificationNote ?? '');
    setVerifyTarget(provider);
  };

  const submitVerification = async () => {
    if (!verifyTarget) return;
    try {
      await adminApi.verifyProvider(verifyTarget.id, true, checklist, verifyNote);
      toast.current?.show({
        severity: 'success',
        summary: t('Verified'),
        detail: t('{{name}} now shows the Verified badge.', { name: verifyTarget.businessName }),
      });
      setVerifyTarget(null);
      setDetailsVisible(false);
      loadProviders();
    } catch (error) {
      toast.current?.show({ severity: 'error', summary: t('Error'), detail: apiErrorMessage(error, 'Failed to verify provider') });
    }
  };

  const handleSuspend = (provider: ProviderProfile) => {
    confirmDialog({
      message: t('Are you sure you want to unverify this provider?'),
      header: t('Unverify Provider'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        try {
          await adminApi.verifyProvider(provider.id, false);
          toast.current?.show({
            severity: 'success',
            summary: t('Unverified'),
            detail: t('Provider unverified successfully'),
          });
          loadProviders();
        } catch (error) {
          toast.current?.show({
            severity: 'error',
            summary: t('Error'),
            detail: t('Failed to unverify provider'),
          });
        }
      },
    });
  };

  const nameTemplate = (rowData: ProviderProfile) => (
    <div className="flex align-items-center gap-2">
      {rowData.logo ? (
        <img
          src={rowData.logo}
          alt={rowData.businessName}
          className="w-2rem h-2rem border-circle"
          style={{ objectFit: 'cover' }}
        />
      ) : (
        <div className="w-2rem h-2rem border-circle bg-primary flex align-items-center justify-content-center text-white text-sm">
          {rowData.businessName?.charAt(0) || 'P'}
        </div>
      )}
      <div>
        <p className="m-0 font-medium">{rowData.businessName}</p>
        <p className="m-0 text-xs text-color-secondary">{rowData.user?.email}</p>
      </div>
    </div>
  );

  const verifiedTemplate = (rowData: ProviderProfile) => (
    <Tag
      value={rowData.isVerified ? t('Verified') : t('Not Verified')}
      severity={rowData.isVerified ? 'success' : 'warning'}
      icon={rowData.isVerified ? 'pi pi-verified' : 'pi pi-clock'}
    />
  );

  const stripeTemplate = (rowData: ProviderProfile) => (
    <Tag
      value={rowData.stripeAccountId ? t('Connected') : t('Not Connected')}
      severity={rowData.stripeAccountId ? 'success' : 'secondary'}
    />
  );

  const actionsTemplate = (rowData: ProviderProfile) => (
    <div className="flex gap-2">
      <Button
        icon="pi pi-eye"
        aria-label={t('View details')}
        className="p-button-rounded p-button-text"
        onClick={() => {
          setSelectedProvider(rowData);
          setDetailsVisible(true);
        }}
      />
      {!rowData.isVerified && (
        <Button
          icon="pi pi-verified"
          className="p-button-rounded p-button-text p-button-success"
          onClick={() => handleVerify(rowData)}
          tooltip={t('Verify')}
        aria-label={t('Verify')}
      />
      )}
      {rowData.isVerified && (
        <Button
          icon="pi pi-ban"
          className="p-button-rounded p-button-text p-button-danger"
          onClick={() => handleSuspend(rowData)}
          tooltip={t('Unverify')}
        aria-label={t('Unverify')}
      />
      )}
    </div>
  );

  const header = (
    <div className="flex flex-column lg:flex-row gap-3 justify-content-between lg:align-items-center">
      <div className="flex flex-wrap align-items-center gap-2">
        <span className="p-input-icon-left flex-grow-1 md:flex-grow-0">
          <i className="pi pi-search" />
          <InputText
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder={t('Search providers...')}
            className="w-full"
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          />
        </span>
        <Button icon="pi pi-search" onClick={handleSearch} aria-label={t('Search')} />
        <div className="flex align-items-center gap-2">
          <Checkbox
            inputId="only-unverified"
            checked={onlyUnverified}
            onChange={(e) => {
              setOnlyUnverified(!!e.checked);
              setFirst(0);
            }}
          />
          <label htmlFor="only-unverified">{t('Unverified only')}</label>
        </div>
      </div>
      <span className="text-color-secondary">{tn('{{count}} provider in total', '{{count}} providers in total', totalRecords)}</span>
    </div>
  );

  if (loading && providers.length === 0) {
    return (
      <div>
        <h2 className="text-2xl font-bold mb-4">{t('Providers')}</h2>
        <Card>
          <Skeleton height="400px" />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <Toast ref={toast} />
      <ConfirmDialog />

      <h2 className="text-2xl font-bold mb-4">{t('Providers')}</h2>

      <Card>
        <DataTable
          value={providers}
          responsiveLayout="stack" breakpoint="767.98px"
          paginator
          lazy
          first={first}
          rows={rows}
          totalRecords={totalRecords}
          onPage={(e) => setFirst(e.first)}
          loading={loading}
          header={header}
          emptyMessage={t('No providers found')}
        >
          <Column header={t('Business')} body={nameTemplate} />
          <Column field="city" header={t('Location')} />
          <Column field="phone" header={t('Phone')} />
          <Column header={t('Verified')} body={verifiedTemplate} />
          <Column header={t('Stripe')} body={stripeTemplate} />
          <Column
            field="createdAt"
            header={t('Joined')}
            body={(row) => new Date(row.createdAt).toLocaleDateString(localeTag())}
          />
          <Column body={actionsTemplate} style={{ width: '150px' }} />
        </DataTable>
      </Card>

      {/* Provider Details Dialog */}
      <Dialog
        header={t('Provider Details')}
        visible={detailsVisible}
        onHide={() => setDetailsVisible(false)}
        style={{ width: '600px' }}
      >
        {selectedProvider && (
          <div className="flex flex-column gap-4">
            <div className="flex align-items-center gap-4">
              {selectedProvider.logo ? (
                <img
                  src={selectedProvider.logo}
                  alt={selectedProvider.businessName}
                  className="w-5rem h-5rem border-circle"
                  style={{ objectFit: 'cover' }}
                />
              ) : (
                <div className="w-5rem h-5rem border-circle bg-primary flex align-items-center justify-content-center">
                  <span className="text-3xl text-white font-bold">
                    {selectedProvider.businessName?.charAt(0) || 'P'}
                  </span>
                </div>
              )}
              <div>
                <h3 className="m-0">{selectedProvider.businessName}</h3>
                <p className="text-color-secondary m-0">{selectedProvider.user?.email}</p>
                <div className="flex gap-2 mt-2">
                  {selectedProvider.isVerified && (
                    <Tag value={t('Verified')} severity="success" icon="pi pi-verified" />
                  )}
                  {selectedProvider.stripeAccountId && (
                    <Tag value={t('Stripe Connected')} severity="success" />
                  )}
                </div>
              </div>
            </div>

            <div className="grid">
              <div className="col-6">
                <p className="text-color-secondary text-sm mb-1">{t('Phone')}</p>
                <p className="m-0 font-medium">{selectedProvider.phone || '-'}</p>
              </div>
              <div className="col-6">
                <p className="text-color-secondary text-sm mb-1">{t('Website')}</p>
                <p className="m-0 font-medium">
                  {selectedProvider.website ? (
                    <a href={selectedProvider.website} target="_blank" rel="noopener noreferrer">
                      {selectedProvider.website}
                    </a>
                  ) : (
                    '-'
                  )}
                </p>
              </div>
              <div className="col-6">
                <p className="text-color-secondary text-sm mb-1">{t('City')}</p>
                <p className="m-0 font-medium">{selectedProvider.city || '-'}</p>
              </div>
              <div className="col-6">
                <p className="text-color-secondary text-sm mb-1">{t('Address')}</p>
                <p className="m-0 font-medium">{selectedProvider.address || '-'}</p>
              </div>
              <div className="col-12">
                <p className="text-color-secondary text-sm mb-1">{t('Description')}</p>
                <p className="m-0">{selectedProvider.description || '-'}</p>
              </div>
            </div>

            <div className="flex gap-2 justify-content-end">
              {!selectedProvider.isVerified && (
                <Button
                  label={t('Verify Provider')}
                  icon="pi pi-verified"
                  onClick={() => {
                    handleVerify(selectedProvider);
                    setDetailsVisible(false);
                  }}
                />
              )}
              {selectedProvider.isVerified && (
                <Button
                  label={t('Unverify')}
                  icon="pi pi-ban"
                  className="p-button-danger p-button-outlined"
                  onClick={() => {
                    handleSuspend(selectedProvider);
                    setDetailsVisible(false);
                  }}
                />
              )}
            </div>
          </div>
        )}
      </Dialog>
      <Dialog
        header={verifyTarget ? t('Verify {{name}}', { name: verifyTarget.businessName }) : ''}
        visible={verifyTarget !== null}
        onHide={() => setVerifyTarget(null)}
        style={{ width: '460px' }}
        breakpoints={{ '500px': '95vw' }}
        footer={
          <div className="flex justify-content-end gap-2">
            <Button label={t('Cancel')} className="p-button-text" onClick={() => setVerifyTarget(null)} />
            <Button
              label={t('Verify')}
              icon="pi pi-verified"
              onClick={submitVerification}
              disabled={!Object.values(checklist).every(Boolean)}
            />
          </div>
        }
      >
        <p className="mt-0 text-color-secondary">
          {t('The Verified badge tells couples we checked this business. Tick what you checked.')}
        </p>
        {(
          [
            ['identity', t('Identity of the owner (ID card)')],
            ['businessRegistration', t('Business registration (registre de commerce or tax ID)')],
            ['portfolio', t('Real work: photos or references are genuine')],
            ['phone', t('Phone number answered by the business')],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="field-checkbox">
            <Checkbox
              inputId={`check-${key}`}
              checked={checklist[key]}
              onChange={(e) => setChecklist((c) => ({ ...c, [key]: !!e.checked }))}
            />
            <label htmlFor={`check-${key}`}>{label}</label>
          </div>
        ))}
        <label htmlFor="verify-note" className="services-form-label mt-2 block">{t('Note (internal)')}</label>
        <InputTextarea
          id="verify-note"
          value={verifyNote}
          onChange={(e) => setVerifyNote(e.target.value)}
          rows={3}
          className="w-full"
          placeholder={t('How and when you checked')}
        />
      </Dialog>
    </div>
  );
}
