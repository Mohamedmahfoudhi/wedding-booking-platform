import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { logout } from '../store/slices/authSlice';
import { Button } from 'primereact/button';
import { Menu } from 'primereact/menu';
import { Sidebar } from 'primereact/sidebar';
import { useRef, useState } from 'react';
import WorkspaceNav from '../components/layout/WorkspaceNav';
import { activeNavLabel, WorkspaceNavItem } from '../components/layout/navItems';
import { t, currentLanguage } from '../i18n';

const ROOT = '/admin';

const navItems: WorkspaceNavItem[] = [
  { label: t('Dashboard'), icon: 'pi pi-home', path: ROOT },
  { label: t('Users'), icon: 'pi pi-users', path: '/admin/users' },
  { label: t('Providers'), icon: 'pi pi-briefcase', path: '/admin/providers' },
  { label: t('Services'), icon: 'pi pi-list', path: '/admin/services' },
  { label: t('Reviews'), icon: 'pi pi-star', path: '/admin/reviews' },
  { label: t('Categories'), icon: 'pi pi-tags', path: '/admin/categories' },
  { label: t('Billing'), icon: 'pi pi-credit-card', path: '/admin/billing' },
  { label: t('Audit log'), icon: 'pi pi-history', path: '/admin/audit-log' },
];

const adminLinkStyle = (active: boolean): React.CSSProperties => ({
  color: active ? '#818cf8' : '#94a3b8',
  background: active ? 'rgba(129, 140, 248, 0.1)' : 'transparent',
});

export default function AdminLayout() {
  const { user } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const menuRef = useRef<Menu>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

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

  const logo = (
    <div className="sidebar-logo" style={{ borderColor: '#334155' }}>
      <Link to={ROOT} className="no-underline text-white" onClick={() => setDrawerOpen(false)}>
        <i className="pi pi-shield mr-2" aria-hidden="true"></i>
        {t('Admin Panel')}
      </Link>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <a href="#main-content" className="skip-link">{t('Skip to main content')}</a>
      {/* Desktop sidebar */}
      <aside className="sidebar" style={{ background: '#1e293b' }}>
        {logo}
        <WorkspaceNav items={navItems} rootPath={ROOT} linkStyle={adminLinkStyle} />
      </aside>

      {/* Mobile drawer */}
      <Sidebar
        visible={drawerOpen}
        onHide={() => setDrawerOpen(false)}
        position={currentLanguage() === 'ar' ? 'right' : 'left'}
        className="workspace-drawer workspace-drawer--dark"
        aria-label={t('Admin navigation')}
      >
        {logo}
        <WorkspaceNav
          items={navItems}
          rootPath={ROOT}
          linkStyle={adminLinkStyle}
          onNavigate={() => setDrawerOpen(false)}
        />
      </Sidebar>

      {/* Main content */}
      <div className="main-with-sidebar flex-grow-1 surface-ground">
        <header className="provider-header">
          <div className="flex align-items-center gap-2">
            <Button
              icon="pi pi-bars"
              className="p-button-text p-button-rounded workspace-menu-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('Open menu')}
            />
            <h1 className="text-xl font-semibold m-0">
              {activeNavLabel(navItems, pathname, ROOT) ?? t('Admin Dashboard')}
            </h1>
          </div>
          <div className="flex align-items-center gap-3">
            <button
              type="button"
              className="workspace-user-trigger"
              onClick={(e) => menuRef.current?.toggle(e)}
              aria-haspopup="menu"
              aria-label={t('Account menu')}
            >
              <span className="w-2rem h-2rem border-circle bg-primary flex align-items-center justify-content-center text-white">
                {user?.firstName?.charAt(0) || 'A'}
              </span>
              <span className="font-medium hidden md:inline">{user?.firstName || t('Admin')}</span>
              <i className="pi pi-chevron-down text-sm" aria-hidden="true"></i>
            </button>
            <Menu model={userMenuItems} popup ref={menuRef} />
          </div>
        </header>

        <main id="main-content" className="p-3 md:p-4" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
