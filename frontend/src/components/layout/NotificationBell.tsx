import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Badge } from 'primereact/badge';
import { OverlayPanel } from 'primereact/overlaypanel';
import { notificationsApi } from '../../api/client';
import { Notification, UserRole } from '../../types';
import { formatDate } from '../../utils/format';
import { t } from '../../i18n';

const REFRESH_MS = 60_000;

/** Where a notification should take its reader, by type and role. */
function notificationLink(n: Notification, role?: UserRole): string | null {
  const data = (n.data ?? {}) as Record<string, string | undefined>;
  const isProvider = role === UserRole.PROVIDER;
  switch (n.type) {
    case 'booking_created':
    case 'booking_confirmed':
    case 'booking_cancelled':
    case 'booking_completed':
    case 'booking_reminder':
      if (isProvider) return data.bookingId ? `/provider/bookings?id=${data.bookingId}` : '/provider/bookings';
      return '/account/bookings';
    case 'service_approved':
    case 'service_rejected':
      return '/provider/services';
    case 'new_review':
      return '/provider/reviews';
    case 'review_response':
      return data.serviceId ? `/services/${data.serviceId}` : null;
    case 'new_message':
      return isProvider ? '/provider/messages' : '/account/messages';
    case 'provider_verified':
      return '/provider/settings';
    case 'system_update':
      return typeof data.kind === 'string' && (data.kind.startsWith('plan') || data.kind.endsWith('_paid'))
        ? '/provider/billing'
        : null;
    default:
      return null;
  }
}

export default function NotificationBell({ role }: { role?: UserRole }) {
  const navigate = useNavigate();
  const panelRef = useRef<OverlayPanel>(null);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);

  const loadCount = useCallback(async () => {
    try {
      const response = await notificationsApi.getUnreadCount();
      setUnread(response.data.data?.count ?? 0);
    } catch {
      // A failed badge refresh is not worth interrupting the user for.
    }
  }, []);

  useEffect(() => {
    loadCount();
    const timer = setInterval(loadCount, REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadCount]);

  const loadItems = async () => {
    setLoading(true);
    try {
      const response = await notificationsApi.getAll(1, 10);
      setItems(response.data.data?.notifications || []);
    } catch (error) {
      console.error('Failed to load notifications', error);
    } finally {
      setLoading(false);
    }
  };

  const open = (event: React.MouseEvent) => {
    panelRef.current?.toggle(event);
    loadItems();
  };

  const openItem = async (n: Notification) => {
    if (!n.isRead) {
      setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, isRead: true } : i)));
      setUnread((count) => Math.max(0, count - 1));
      notificationsApi.markAsRead(n.id).catch(() => loadCount());
    }
    const link = notificationLink(n, role);
    if (link) {
      panelRef.current?.hide();
      navigate(link);
    }
  };

  const markAllRead = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
      setUnread(0);
    } catch (error) {
      console.error('Failed to mark notifications as read', error);
    }
  };

  return (
    <>
      <Button
        icon="pi pi-bell"
        className="p-button-text p-button-rounded p-overlay-badge notification-bell"
        onClick={open}
        aria-label={unread > 0 ? t('Notifications, {{count}} unread', { count: unread }) : t('Notifications')}
        aria-haspopup="dialog"
      >
        {unread > 0 && <Badge value={unread > 99 ? '99+' : unread} severity="danger" />}
      </Button>
      <OverlayPanel ref={panelRef} className="notification-panel" aria-label={t('Notifications')}>
        <div className="notification-panel-head">
          <span className="font-semibold">{t('Notifications')}</span>
          {unread > 0 && (
            <button type="button" className="notification-panel-link" onClick={markAllRead}>
              {t('Mark all as read')}
            </button>
          )}
        </div>
        {loading && items.length === 0 ? (
          <p className="notification-panel-empty">{t('Loading…')}</p>
        ) : items.length === 0 ? (
          <p className="notification-panel-empty">{t("You're all caught up.")}</p>
        ) : (
          <ul className="notification-list">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={`notification-item ${n.isRead ? '' : 'is-unread'}`}
                  onClick={() => openItem(n)}
                >
                  <span className="notification-item-title">{n.title}</span>
                  <span className="notification-item-message">{n.message}</span>
                  <span className="notification-item-date">{formatDate(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </OverlayPanel>
    </>
  );
}
