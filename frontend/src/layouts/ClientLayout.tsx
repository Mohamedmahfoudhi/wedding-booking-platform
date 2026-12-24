import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { logout } from '../store/slices/authSlice';
import { Menu } from 'primereact/menu';
import { useRef } from 'react';
import { useBrandTheme } from '../hooks/useBrandTheme';
import NotificationBell from '../components/layout/NotificationBell';
import LanguageSwitcher from '../components/layout/LanguageSwitcher';
import { t } from '../i18n';

const navItems = [
  { label: t('Dashboard'), icon: 'pi pi-home', path: '/account' },
  { label: t('My Bookings'), icon: 'pi pi-calendar', path: '/account/bookings' },
  { label: t('Favorites'), icon: 'pi pi-heart', path: '/account/favorites' },
  { label: t('Messages'), icon: 'pi pi-comments', path: '/account/messages' },
  { label: t('Settings'), icon: 'pi pi-cog', path: '/account/settings' },
];

export default function ClientLayout() {
  useBrandTheme();
  const { user } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const menuRef = useRef<Menu>(null);

  const handleLogout = () => {
    dispatch(logout());
    navigate('/');
  };

  const userMenuItems = [
    {
      label: t('View Marketplace'),
      icon: 'pi pi-external-link',
      command: () => navigate('/'),
    },
    { separator: true },
    {
      label: t('Logout'),
      icon: 'pi pi-sign-out',
      command: handleLogout,
    },
  ];

  return (
    <div className="min-h-screen surface-ground">
      <a href="#main-content" className="skip-link">{t('Skip to main content')}</a>
      {/* Header */}
      <header className="surface-card shadow-1 sticky top-0 z-5">
        <div className="container flex align-items-center justify-content-between py-3">
          <Link to="/" className="flex align-items-center gap-2 no-underline" aria-label={t('WeddingBook')}>
            <i className="pi pi-heart-fill text-primary text-2xl" aria-hidden="true"></i>
            <span className="client-brand-text text-xl font-bold text-primary">{t('WeddingBook')}</span>
          </Link>

          <nav className="client-nav hidden lg:flex gap-1">
            {navItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`no-underline flex align-items-center gap-2 px-3 py-2 border-round ${
                  location.pathname === item.path
                    ? 'text-primary bg-primary-50'
                    : 'text-color-secondary hover:text-primary'
                }`}
              >
                <i className={item.icon} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>

          <div className="client-header-actions flex align-items-center gap-2">
            <NotificationBell role={user?.role} />
            <LanguageSwitcher />
            <button
              type="button"
              className="workspace-user-trigger"
              onClick={(e) => menuRef.current?.toggle(e)}
              aria-haspopup="menu"
              aria-label={t('Account menu')}
            >
              <span className="w-2rem h-2rem border-circle bg-primary flex align-items-center justify-content-center text-white">
                {user?.firstName?.charAt(0) || 'U'}
              </span>
              <span className="font-medium hidden md:inline">{user?.firstName}</span>
              <i className="client-user-chevron pi pi-chevron-down text-sm" aria-hidden="true"></i>
            </button>
            <Menu model={userMenuItems} popup ref={menuRef} />
          </div>
        </div>
      </header>

      {/* Mobile Navigation */}
      <div className="lg:hidden surface-card border-bottom-1 surface-border">
        <div className="flex overflow-x-auto">
          {navItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`flex-shrink-0 no-underline flex align-items-center gap-2 px-4 py-3 ${
                location.pathname === item.path
                  ? 'text-primary border-bottom-2 border-primary'
                  : 'text-color-secondary'
              }`}
            >
              <i className={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Main content */}
      <main id="main-content" tabIndex={-1}>
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="surface-card border-top-1 surface-border mt-6">
        <div className="container py-4 text-center text-color-secondary">
          <p>&copy; {new Date().getFullYear()} {t('WeddingBook. All rights reserved.')}</p>
        </div>
      </footer>
    </div>
  );
}
