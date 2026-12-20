import { Outlet, Link, useNavigate } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { logout } from '../store/slices/authSlice';
import { Button } from 'primereact/button';
import { Menu } from 'primereact/menu';
import { Sidebar } from 'primereact/sidebar';
import { useRef, useState } from 'react';
import { useBrandTheme } from '../hooks/useBrandTheme';
import NotificationBell from '../components/layout/NotificationBell';
import LanguageSwitcher from '../components/layout/LanguageSwitcher';
import { currentLanguage, t } from '../i18n';

const NAV_LINKS = [
  { label: 'Find Services', path: '/search' },
  { label: 'Venues', path: '/categories/salles-des-fetes' },
  { label: 'Photographers', path: '/categories/photographes' },
];

export default function PublicLayout() {
  useBrandTheme();
  const { isAuthenticated, user } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const menuRef = useRef<Menu>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = () => setDrawerOpen(false);
  const handleLogout = () => {
    dispatch(logout());
    navigate('/');
  };

  const userMenuItems = [
    {
      label: t('My Account'),
      icon: 'pi pi-user',
      command: () => navigate('/account'),
    },
    {
      label: t('My Bookings'),
      icon: 'pi pi-calendar',
      command: () => navigate('/account/bookings'),
    },
    {
      label: t('My Favorites'),
      icon: 'pi pi-heart',
      command: () => navigate('/account/favorites'),
    },
    {
      label: t('Messages'),
      icon: 'pi pi-comments',
      command: () => navigate('/account/messages'),
    },
    { separator: true },
    ...(user?.role === 'provider'
      ? [
          {
            label: t('Provider Dashboard'),
            icon: 'pi pi-chart-bar',
            command: () => navigate('/provider'),
          },
        ]
      : []),
    ...(user?.role === 'admin'
      ? [
          {
            label: t('Admin Dashboard'),
            icon: 'pi pi-cog',
            command: () => navigate('/admin'),
          },
        ]
      : []),
    { separator: true },
    {
      label: t('Logout'),
      icon: 'pi pi-sign-out',
      command: handleLogout,
    },
  ];

  return (
    <div className="min-h-screen flex flex-column">
      <a href="#main-content" className="skip-link">{t('Skip to main content')}</a>
      {/* Header */}
      <header className="surface-card shadow-1 sticky top-0 z-5">
        <div className="container flex align-items-center justify-content-between py-3">
          {/* Logo */}
          <Link to="/" className="flex align-items-center gap-2 no-underline">
            <i className="pi pi-heart-fill text-primary text-2xl"></i>
            <span className="text-xl font-bold text-primary">{t('WeddingBook')}</span>
          </Link>

          {/* Navigation */}
          {/* Full navigation from 992px; below that it lives in the menu drawer */}
          <nav className="hidden lg:flex gap-4">
            {NAV_LINKS.map((link) => (
              <Link key={link.path} to={link.path} className="text-color-secondary hover:text-primary no-underline">
                {t(link.label)}
              </Link>
            ))}
          </nav>

          {/* Auth buttons */}
          <div className="flex align-items-center gap-2">
            <LanguageSwitcher />
            {isAuthenticated ? (
              <>
                <NotificationBell role={user?.role} />
                <Button
                  label={user?.firstName || t('Account')}
                  icon="pi pi-user"
                  className="p-button-outlined hidden md:inline-flex"
                  onClick={(e) => menuRef.current?.toggle(e)}
                />
                <Menu model={userMenuItems} popup ref={menuRef} />
              </>
            ) : (
              <>
                <Button
                  label={t('Login')}
                  className="p-button-text hidden md:inline-flex"
                  onClick={() => navigate('/login')}
                />
                <Button
                  label={t('Sign Up')}
                  className="hidden md:inline-flex"
                  onClick={() => navigate('/register')}
                />
              </>
            )}
            <Button
              icon="pi pi-bars"
              className="p-button-text p-button-rounded lg:hidden"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('Open menu')}
              aria-expanded={drawerOpen}
            />
          </div>
        </div>
      </header>

      {/* Menu drawer (phones and tablets) */}
      <Sidebar
        visible={drawerOpen}
        onHide={closeDrawer}
        position={currentLanguage() === 'ar' ? 'left' : 'right'}
        className="public-drawer"
        aria-label={t('Menu')}
      >
        <nav className="public-drawer-nav" aria-label={t('Menu')}>
          {NAV_LINKS.map((link) => (
            <Link key={link.path} to={link.path} onClick={closeDrawer}>
              {t(link.label)}
            </Link>
          ))}
        </nav>
        <div className="public-drawer-account">
          {isAuthenticated ? (
            <>
              {userMenuItems
                .filter((item, i, all) => !('separator' in item) || (i > 0 && !('separator' in all[i - 1])))
                .map((item, i) =>
                'separator' in item ? (
                  <hr key={`sep-${i}`} />
                ) : (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      item.command();
                    }}
                  >
                    <i className={item.icon} aria-hidden="true" />
                    {item.label}
                  </button>
                ),
              )}
            </>
          ) : (
            <>
              <Button
                label={t('Sign Up')}
                className="w-full"
                onClick={() => {
                  closeDrawer();
                  navigate('/register');
                }}
              />
              <Button
                label={t('Login')}
                className="p-button-outlined w-full"
                onClick={() => {
                  closeDrawer();
                  navigate('/login');
                }}
              />
            </>
          )}
        </div>
      </Sidebar>

      {/* Main content */}
      <main id="main-content" className="flex-grow-1" tabIndex={-1}>
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="site-footer surface-card border-top-1 surface-border mt-6">
        <div className="container py-5">
          <div className="grid">
            <div className="col-12 md:col-4">
              <div className="flex align-items-center gap-2 mb-3">
                <i className="pi pi-heart-fill text-primary text-xl"></i>
                <span className="text-xl font-bold">{t('WeddingBook')}</span>
              </div>
              <p className="text-color-secondary line-height-3">
                {t('Your one-stop marketplace for all wedding services in Tunisia. Find the perfect vendors for your special day.')}
              </p>
            </div>
            <div className="col-12 md:col-2">
              <h4 className="mb-3">{t('Categories')}</h4>
              <ul className="list-none p-0 m-0">
                <li className="mb-2">
                  <Link to="/categories/salles-des-fetes" className="text-color-secondary hover:text-primary">
                    {t('Venues')}
                  </Link>
                </li>
                <li className="mb-2">
                  <Link to="/categories/photographes" className="text-color-secondary hover:text-primary">
                    {t('Photographers')}
                  </Link>
                </li>
                <li className="mb-2">
                  <Link to="/categories/traiteurs" className="text-color-secondary hover:text-primary">
                    {t('Caterers')}
                  </Link>
                </li>
              </ul>
            </div>
            <div className="col-12 md:col-2">
              <h4 className="mb-3">{t('For Vendors')}</h4>
              <ul className="list-none p-0 m-0">
                <li className="mb-2">
                  <Link to="/register?role=provider" className="text-color-secondary hover:text-primary">
                    {t('Join as Vendor')}
                  </Link>
                </li>
                <li className="mb-2">
                  <Link to="/provider" className="text-color-secondary hover:text-primary">
                    {t('Vendor Dashboard')}
                  </Link>
                </li>
              </ul>
            </div>
            <div className="col-12 md:col-4">
              <h4 className="mb-3">{t('Contact')}</h4>
              <p className="text-color-secondary mb-2">
                <i className="pi pi-envelope mr-2" aria-hidden="true"></i>
                <a href="mailto:contact@weddingbook.tn" className="text-color-secondary">
                  {t('contact@weddingbook.tn')}
                </a>
              </p>
              <p className="mb-2">
                <Link to="/terms" className="text-color-secondary hover:text-primary">
                  {t('Terms of Service')}
                </Link>
              </p>
              <p className="m-0">
                <Link to="/privacy" className="text-color-secondary hover:text-primary">
                  {t('Privacy Policy')}
                </Link>
              </p>
            </div>
          </div>
          <div className="border-top-1 surface-border mt-4 pt-4 text-center text-color-secondary">
            <p>&copy; {new Date().getFullYear()} {t('WeddingBook. All rights reserved.')}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
