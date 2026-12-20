import { useCallback, useEffect, useState } from 'react';
import { DataTable, DataTablePageEvent } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { adminApi } from '../../api/client';
import { localeTag, t } from '../../i18n';

interface AuditEntry {
  id: string;
  actorEmail: string;
  action: string;
  route: string;
  targetId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

const PAGE_SIZE = 30;

/** Every change made by an admin, newest first. */
export default function AdminAuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [first, setFirst] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await adminApi.getAuditLog(first / PAGE_SIZE + 1, PAGE_SIZE);
      setEntries(response.data.data?.entries || []);
      setTotal(response.data.data?.meta?.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, [first]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="dashboard-panel">
      <h2 className="dashboard-panel-title mt-0">{t('Audit log')}</h2>
      <p className="text-sm text-color-secondary mt-0">
        {t("Every change made from the admin panel, with who made it. Kept for accountability; it can't be edited.")}
      </p>
      <DataTable
        value={entries}
        lazy
        paginator
        first={first}
        rows={PAGE_SIZE}
        totalRecords={total}
        onPage={(e: DataTablePageEvent) => setFirst(e.first)}
        loading={loading}
        responsiveLayout="stack" breakpoint="767.98px"
        size="small"
        emptyMessage={t('No admin changes recorded yet.')}
      >
        <Column
          header={t('When')}
          body={(e: AuditEntry) =>
            new Date(e.createdAt).toLocaleString(localeTag(), { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' })
          }
        />
        <Column header={t('Who')} field="actorEmail" />
        <Column header={t('What')} field="action" />
        <Column header={t('Record')} body={(e: AuditEntry) => <code className="text-xs">{e.targetId ?? '—'}</code>} />
        <Column
          header={t('Details')}
          body={(e: AuditEntry) =>
            e.details ? (
              <code className="text-xs" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {JSON.stringify(e.details)}
              </code>
            ) : (
              '—'
            )
          }
        />
      </DataTable>
    </div>
  );
}
