import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, DataTablePageEvent } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { Rating } from 'primereact/rating';
import { InputSwitch } from 'primereact/inputswitch';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { adminApi } from '../../api/client';
import { Review } from '../../types';
import { formatDate } from '../../utils/format';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { t } from '../../i18n';

const PAGE_SIZE = 20;

type FilterKey = 'all' | 'low' | 'hidden';

const FILTERS: { key: FilterKey; label: string; params: { visibility?: 'visible' | 'hidden'; maxRating?: number } }[] = [
  { key: 'all', label: t('All reviews'), params: {} },
  { key: 'low', label: t('Low ratings (1–2★)'), params: { maxRating: 2 } },
  { key: 'hidden', label: t('Hidden'), params: { visibility: 'hidden' } },
];

/** Review moderation: hide or delete reviews; low ratings are worth a look first. */
export default function AdminReviews() {
  const toast = useRef<Toast>(null);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [total, setTotal] = useState(0);
  const [first, setFirst] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = FILTERS.find((f) => f.key === filter)!.params;
      const response = await adminApi.getReviews(first / PAGE_SIZE + 1, PAGE_SIZE, params);
      setReviews(response.data.data?.reviews || []);
      setTotal(response.data.data?.meta?.total ?? 0);
    } catch (error) {
      toast.current?.show({ severity: 'error', summary: t('Error'), detail: apiErrorMessage(error, 'Failed to load reviews') });
    } finally {
      setLoading(false);
    }
  }, [filter, first]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleVisibility = async (review: Review) => {
    try {
      await adminApi.toggleReviewVisibility(review.id);
      toast.current?.show({
        severity: 'success',
        summary: review.isVisible ? t('Review hidden') : t('Review visible again'),
        detail: t('Ratings were recalculated.'),
      });
      load();
    } catch (error) {
      toast.current?.show({ severity: 'error', summary: t('Error'), detail: apiErrorMessage(error, 'Could not update the review') });
    }
  };

  const remove = (review: Review) =>
    confirmDialog({
      header: t('Delete review'),
      message: t('Delete this review permanently? Hiding it is usually enough and can be undone.'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        try {
          await adminApi.deleteReview(review.id);
          toast.current?.show({ severity: 'success', summary: t('Review deleted') });
          load();
        } catch (error) {
          toast.current?.show({ severity: 'error', summary: t('Error'), detail: apiErrorMessage(error, 'Could not delete the review') });
        }
      },
    });

  const sendReminders = async () => {
    try {
      const response = await adminApi.sendReviewReminders();
      const { reviewRequests, completionReminders } = response.data.data;
      toast.current?.show({
        severity: 'success',
        summary: t('Reminders sent'),
        detail: t('{{requests}} review request(s), {{reminders}} completion reminder(s). This also runs every day at 10:00.', { requests: reviewRequests, reminders: completionReminders }),
      });
    } catch (error) {
      toast.current?.show({ severity: 'error', summary: t('Error'), detail: apiErrorMessage(error, 'Could not send reminders') });
    }
  };

  return (
    <div>
      <Toast ref={toast} />
      <ConfirmDialog />
      <div className="dashboard-panel">
        <div className="flex flex-column md:flex-row md:justify-content-between md:align-items-center gap-3 mb-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('Filter reviews')}>
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={filter === f.key}
                className={`services-filter-chip ${filter === f.key ? 'is-active' : ''}`}
                onClick={() => {
                  setFilter(f.key);
                  setFirst(0);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Button
            label={t('Send review reminders now')}
            icon="pi pi-send"
            className="p-button-outlined p-button-sm"
            onClick={sendReminders}
          />
        </div>

        <DataTable
          value={reviews}
          lazy
          paginator
          first={first}
          rows={PAGE_SIZE}
          totalRecords={total}
          onPage={(e: DataTablePageEvent) => setFirst(e.first)}
          loading={loading}
          responsiveLayout="stack" breakpoint="767.98px"
          emptyMessage={t('No reviews in this view.')}
        >
          <Column header={t('Rating')} body={(r: Review) => <Rating value={r.rating} readOnly cancel={false} />} />
          <Column
            header={t('Review')}
            style={{ maxWidth: '24rem' }}
            body={(r: Review) => (
              <div className="flex flex-column gap-1">
                <span className={r.isVisible ? '' : 'text-color-secondary'}>{r.comment || <em>{t('No comment')}</em>}</span>
                {r.providerResponse && (
                  <span className="text-xs text-color-secondary">{t('Response:')} {r.providerResponse}</span>
                )}
              </div>
            )}
          />
          <Column
            header={t('Service')}
            body={(r: Review) =>
              r.service ? (
                <div className="flex flex-column">
                  <Link to={`/services/${r.service.id}`} target="_blank">{r.service.name}</Link>
                  <span className="text-xs text-color-secondary">{r.service.provider?.businessName}</span>
                </div>
              ) : (
                '—'
              )
            }
          />
          <Column
            header={t('By')}
            body={(r: Review) => `${r.client?.firstName ?? ''} ${r.client?.lastName ?? ''}`.trim() || '—'}
          />
          <Column header={t('Date')} body={(r: Review) => formatDate(r.createdAt)} />
          <Column
            header={t('Visible')}
            body={(r: Review) => (
              <InputSwitch
                checked={r.isVisible}
                onChange={() => toggleVisibility(r)}
                aria-label={r.isVisible ? t('Hide review') : t('Show review')}
              />
            )}
          />
          <Column
            body={(r: Review) => (
              <Button
                icon="pi pi-trash"
                className="p-button-text p-button-danger p-button-rounded"
                aria-label={t('Delete review')}
                onClick={() => remove(r)}
              />
            )}
          />
        </DataTable>
      </div>
    </div>
  );
}
