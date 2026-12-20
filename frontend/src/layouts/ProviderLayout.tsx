import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { logout } from '../store/slices/authSlice';
import { Button } from 'primereact/button';
import { Menu } from 'primereact/menu';
import { Sidebar } from 'primereact/sidebar';
import { useRef, useState } from 'react';
import WorkspaceNav from '../components/layout/WorkspaceNav';
import { activeNavLabel, isNavItemActive, WorkspaceNavItem } from '../components/layout/navItems';
import NotificationBell from '../components/layout/NotificationBell';
import { UserRole } from '../types';

const ROOT = '/provider';

// The four destinations used most on a phone; everything else is under "More".
const tabItems: WorkspaceNavItem[] = [
  { label: 'Home', icon: 'pi pi-home', path: ROOT },
  { label: 'Bookings', icon: 'pi pi-calendar', path: '/provider/bookings' },
  { label: 'Calendar', icon: 'pi pi-calendar-plus', path: '/provider/calendar' },
  { label: 'Messages', icon: 'pi pi-comments', path: '/provider/messages' },
];

const navItems: WorkspaceNavItem[] = [
  { label: 'Dashboard', icon: 'pi pi-home', path: ROOT },
  { label: 'Bookings', icon: 'pi pi-calendar', path: '/provider/bookings' },
  { label: 'Calendar', icon: 'pi pi-calendar-plus', path: '/provider/calendar' },
  { label: 'Messages', icon: 'pi pi-comments', path: '/provider/messages' },
  { label: 'Clients', icon: 'pi pi-users', path: '/provider/clients' },
  { label: 'Services', icon: 'pi pi-list', path: '/provider/services' },
  { label: 'Reviews', icon: 'pi pi-star', path: '/provider/reviews' },
  { label: 'Plan & billing', icon: 'pi pi-credit-card', path: '/provider/billing' },
  { label: 'Settings', icon: 'pi pi-cog', path: '/provider/settings' },
];

export default function ProviderLayout() {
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
      label: 'View Marketplace',
      icon: 'pi pi-external-link',
      command: () => navigate('/'),
    },
    {
      label: 'Profile Settings',
      icon: 'pi pi-user',
      command: () => navigate('/provider/settings'),
    },
    { separator: true },
    {
      label: 'Logout',
      icon: 'pi pi-sign-out',
      command: handleLogout,
    },
  ];

  const logo = (
    <div className="sidebar-logo">
      <Link to={ROOT} className="no-underline text-primary" onClick={() => setDrawerOpen(false)}>
        <i className="pi pi-heart-fill mr-2" aria-hidden="true"></i>
        WeddingBook
      </Link>
    </div>
  );

  const addServiceButton = (
    <div className="mt-auto pt-4 border-top-1 surface-border">
      <Button
        label="Add Service"
        icon="pi pi-plus"
        className="w-full"
        onClick={() => {
          setDrawerOpen(false);
          navigate('/provider/services/new');
        }}
      />
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {/* Desktop sidebar */}
      <aside className="sidebar flex flex-column">
        {logo}
        <WorkspaceNav items={navItems} rootPath={ROOT} />
        {addServiceButton}
      </aside>

      {/* Mobile drawer */}
      <Sidebar
        visible={drawerOpen}
        onHide={() => setDrawerOpen(false)}
        className="workspace-drawer"
        aria-label="Workspace navigation"
      >
        <div className="flex flex-column h-full">
          {logo}
          <WorkspaceNav items={navItems} rootPath={ROOT} onNavigate={() => setDrawerOpen(false)} />
          {addServiceButton}
        </div>
      </Sidebar>

      {/* Main content */}
      <div className="main-with-sidebar flex-grow-1">
        <header className="provider-header">
          <div className="flex align-items-center gap-2">
            <Button
              icon="pi pi-bars"
              className="p-button-text p-button-rounded workspace-menu-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
            />
            <h1 className="text-xl font-semibold m-0">
              {activeNavLabel(navItems, pathname, ROOT) ?? 'Provider Dashboard'}
            </h1>
          </div>
          <div className="flex align-items-center gap-2 md:gap-3">
            <NotificationBell role={UserRole.PROVIDER} />
            <button
              type="button"
              className="workspace-user-trigger"
              onClick={(e) => menuRef.current?.toggle(e)}
              aria-haspopup="menu"
              aria-label="Account menu"
            >
              <span className="w-2rem h-2rem border-circle bg-primary flex align-items-center justify-content-center text-white">
                {user?.firstName?.charAt(0) || 'U'}
              </span>
              <span className="font-medium hidden md:inline">{user?.firstName}</span>
              <i className="pi pi-chevron-down text-sm" aria-hidden="true"></i>
            </button>
            <Menu model={userMenuItems} popup ref={menuRef} />
          </div>
        </header>

        <main id="main-content" className="p-3 md:p-4 workspace-has-tabbar" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      {/* Bottom tab bar (phones only) */}
      <nav className="workspace-tabbar" aria-label="Quick navigation">
        {tabItems.map((item) => {
          const active = isNavItemActive(item, pathname, ROOT);
          return (
            <Link
              key={item.path}
              to={item.path}
              className={active ? 'is-active' : ''}
              aria-current={active ? 'page' : undefined}
            >
              <i className={item.icon} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => setDrawerOpen(true)} aria-label="More: all sections">
          <i className="pi pi-bars" aria-hidden="true" />
          More
        </button>
      </nav>
    </div>
  );
}
