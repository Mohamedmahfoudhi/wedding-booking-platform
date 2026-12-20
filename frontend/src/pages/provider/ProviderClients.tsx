import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { InputText } from 'primereact/inputtext';
import { Tag } from 'primereact/tag';
import { providerBookingsApi } from '../../api/client';
import { formatDate, formatTND } from '../../utils/format';
import { t } from '../../i18n';

interface Client {
  key: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  hasAccount: boolean;
  bookings: number;
  totalPaid: number;
  balanceDue: number;
  lastEventDate: string | null;
  nextEventDate: string | null;
}

/** Everyone who booked with this provider, from the marketplace or as walk-ins. */
export default function ProviderClients() {
  const [search, setSearch] = useState('');
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      providerBookingsApi
        .getClients(search)
        .then((response) => setClients(response.data.data?.clients || []))
        .catch(() => setClients([]))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  return (
    <div>
      <div className="flex flex-column md:flex-row md:align-items-center md:justify-content-between gap-3 mb-3">
        <div>
          <h2 className="text-2xl font-bold m-0">{t('Clients')}</h2>
          <p className="text-color-secondary m-0 mt-1">
            {t('Everyone who booked with you, from WeddingBook or in person.')}
          </p>
        </div>
        <span className="p-input-icon-left w-full md:w-20rem">
          <i className="pi pi-search" />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Name, phone or email')}
            aria-label={t('Search clients')}
            className="w-full"
          />
        </span>
      </div>

      <div className="dashboard-panel">
        <DataTable
          value={clients}
          loading={loading}
          paginator={clients.length > 20}
          rows={20}
          responsiveLayout="stack" breakpoint="767.98px"
          emptyMessage={search ? t('No client matches your search.') : t('Your clients will appear here after their first booking.')}
        >
          <Column
            header={t('Client')}
            body={(c: Client) => (
              <div className="flex flex-column">
                <span className="font-medium">
                  {c.name || t('Unnamed')}{' '}
                  {c.hasAccount && <Tag value="WeddingBook" severity="info" className="ml-1 text-xs" />}
                </span>
                <span className="text-sm text-color-secondary">{[c.phone, c.email].filter(Boolean).join(' · ')}</span>
              </div>
            )}
          />
          <Column header={t('Bookings')} field="bookings" />
          <Column header={t('Paid')} body={(c: Client) => formatTND(c.totalPaid)} />
          <Column
            header={t('Balance due')}
            body={(c: Client) =>
              c.balanceDue > 0 ? <span className="text-orange-600 font-medium">{formatTND(c.balanceDue)}</span> : '—'
            }
          />
          <Column
            header={t('Next event')}
            body={(c: Client) => (c.nextEventDate ? formatDate(c.nextEventDate) : c.lastEventDate ? t('Last: {{date}}', { date: formatDate(c.lastEventDate) }) : '—')}
          />
          <Column
            body={(c: Client) => (
              <Link to={`/provider/bookings?search=${encodeURIComponent(c.phone || c.email || c.name || '')}`}>
                {t('Bookings')}
              </Link>
            )}
          />
        </DataTable>
      </div>
    </div>
  );
}
