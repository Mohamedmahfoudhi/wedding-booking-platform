import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { InputText } from 'primereact/inputtext';
import { Tag } from 'primereact/tag';
import { providerBookingsApi } from '../../api/client';
import { formatDate, formatTND } from '../../utils/format';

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
          <h2 className="text-2xl font-bold m-0">Clients</h2>
          <p className="text-color-secondary m-0 mt-1">
            Everyone who booked with you, from WeddingBook or in person.
          </p>
        </div>
        <span className="p-input-icon-left w-full md:w-20rem">
          <i className="pi pi-search" />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, phone or email"
            aria-label="Search clients"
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
          responsiveLayout="scroll"
          emptyMessage={search ? 'No client matches your search.' : 'Your clients will appear here after their first booking.'}
        >
          <Column
            header="Client"
            body={(c: Client) => (
              <div className="flex flex-column">
                <span className="font-medium">
                  {c.name || 'Unnamed'}{' '}
                  {c.hasAccount && <Tag value="WeddingBook" severity="info" className="ml-1 text-xs" />}
                </span>
                <span className="text-sm text-color-secondary">{[c.phone, c.email].filter(Boolean).join(' · ')}</span>
              </div>
            )}
          />
          <Column header="Bookings" field="bookings" />
          <Column header="Paid" body={(c: Client) => formatTND(c.totalPaid)} />
          <Column
            header="Balance due"
            body={(c: Client) =>
              c.balanceDue > 0 ? <span className="text-orange-600 font-medium">{formatTND(c.balanceDue)}</span> : '—'
            }
          />
          <Column
            header="Next event"
            body={(c: Client) => (c.nextEventDate ? formatDate(c.nextEventDate) : c.lastEventDate ? `Last: ${formatDate(c.lastEventDate)}` : '—')}
          />
          <Column
            body={(c: Client) => (
              <Link to={`/provider/bookings?search=${encodeURIComponent(c.phone || c.email || c.name || '')}`}>
                Bookings
              </Link>
            )}
          />
        </DataTable>
      </div>
    </div>
  );
}
