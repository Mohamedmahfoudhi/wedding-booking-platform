import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from 'primereact/skeleton';
import { providerBookingsApi } from '../../api/client';
import { Booking } from '../../types';
import { formatDate, formatTND } from '../../utils/format';
import { balanceDue } from '../../utils/payments';
import { t, tn } from '../../i18n';

interface Inbox {
  pendingRequests: { count: number; items: Booking[] };
  balancesDue: Booking[];
  thisWeek: Booking[];
  toComplete: Booking[];
}

const clientName = (b: Booking) =>
  (b.client ? `${b.client.firstName ?? ''} ${b.client.lastName ?? ''}`.trim() : b.clientName?.trim()) || t('Client');

/** "3 h", "2 days": how long a request has been waiting. */
function waitingFor(createdAt: string): string {
  const hours = Math.max(0, Math.round((Date.now() - new Date(createdAt).getTime()) / 3_600_000));
  if (hours < 24) return t('{{hours}} h', { hours });
  const days = Math.round(hours / 24);
  return tn('{{count}} day', '{{count}} days', days);
}

function InboxSection({
  icon,
  tone,
  title,
  empty,
  link,
  children,
}: {
  icon: string;
  tone: 'amber' | 'red' | 'blue' | 'green';
  title: string;
  empty: boolean;
  link?: { to: string; label: string };
  children: React.ReactNode;
}) {
  if (empty) return null;
  return (
    <section className={`inbox-section inbox-section--${tone}`}>
      <header className="inbox-section-head">
        <span className="inbox-section-title">
          <i className={icon} aria-hidden="true" /> {title}
        </span>
        {link && (
          <Link to={link.to} className="inbox-section-link">
            {link.label}
          </Link>
        )}
      </header>
      <ul className="inbox-list">{children}</ul>
    </section>
  );
}

function InboxRow({ booking, detail, aside }: { booking: Booking; detail: string; aside?: string }) {
  return (
    <li>
      <Link to={`/provider/bookings?id=${booking.id}`} className="inbox-row">
        <span className="inbox-row-main">
          <strong>{clientName(booking)}</strong>
          <span className="text-color-secondary">
            {booking.service?.name} · {detail}
          </span>
        </span>
        {aside && <span className="inbox-row-aside">{aside}</span>}
        <i className="pi pi-chevron-right text-color-secondary" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Provider dashboard: the things to act on today, before any statistics. */
export default function ActionInbox() {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    providerBookingsApi
      .getInbox()
      .then((response) => setInbox(response.data.data))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return null;
  if (!inbox) return <Skeleton height="120px" className="mb-3" style={{ borderRadius: 14 }} />;

  const { pendingRequests, balancesDue: dues, thisWeek, toComplete } = inbox;
  const nothingToDo =
    pendingRequests.count === 0 && dues.length === 0 && thisWeek.length === 0 && toComplete.length === 0;

  return (
    <div className="dashboard-panel mb-3" aria-labelledby="inbox-title">
      <div className="dashboard-panel-head">
        <h2 id="inbox-title" className="dashboard-panel-title">{t('Needs your attention')}</h2>
      </div>

      {nothingToDo ? (
        <p className="text-color-secondary m-0">
          <i className="pi pi-check-circle text-green-500 mr-2" aria-hidden="true" />
          {t("You're all caught up: no requests waiting, nothing to collect this month.")}
        </p>
      ) : (
        <div className="inbox-grid">
          <InboxSection
            icon="pi pi-inbox"
            tone="amber"
            title={tn('{{count}} request to answer', '{{count}} requests to answer', pendingRequests.count)}
            empty={pendingRequests.count === 0}
            link={{ to: '/provider/bookings?status=pending', label: t('See all') }}
          >
            {pendingRequests.items.map((b) => (
              <InboxRow
                key={b.id}
                booking={b}
                detail={formatDate(b.eventDate)}
                aside={t('waiting {{time}}', { time: waitingFor(b.createdAt) })}
              />
            ))}
          </InboxSection>

          <InboxSection
            icon="pi pi-wallet"
            tone="red"
            title={t('To collect before the event')}
            empty={dues.length === 0}
          >
            {dues.map((b) => (
              <InboxRow
                key={b.id}
                booking={b}
                detail={formatDate(b.eventDate)}
                aside={t('{{amount}} due', { amount: formatTND(balanceDue(b.total, b.amountPaid)) })}
              />
            ))}
          </InboxSection>

          <InboxSection
            icon="pi pi-calendar"
            tone="blue"
            title={t('This week')}
            empty={thisWeek.length === 0}
            link={{ to: '/provider/calendar', label: t('Calendar') }}
          >
            {thisWeek.map((b) => (
              <InboxRow
                key={b.id}
                booking={b}
                detail={`${formatDate(b.eventDate, { weekday: 'short', day: 'numeric', month: 'short' })}${b.startTime ? ` · ${b.startTime.slice(0, 5)}` : ''}`}
              />
            ))}
          </InboxSection>

          <InboxSection
            icon="pi pi-check-square"
            tone="green"
            title={t('Mark as completed')}
            empty={toComplete.length === 0}
          >
            {toComplete.map((b) => (
              <InboxRow key={b.id} booking={b} detail={t('took place {{date}}', { date: formatDate(b.eventDate) })} />
            ))}
          </InboxSection>
        </div>
      )}
    </div>
  );
}
