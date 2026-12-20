import { Link, useLocation } from 'react-router-dom';
import { isNavItemActive, WorkspaceNavItem } from './navItems';
import { t } from '../../i18n';

/**
 * Sidebar navigation for the provider and admin workspaces, used both in the
 * desktop sidebar and in the mobile drawer.
 */
export default function WorkspaceNav({
  items,
  rootPath,
  onNavigate,
  linkStyle,
}: {
  items: WorkspaceNavItem[];
  rootPath: string;
  onNavigate?: () => void;
  linkStyle?: (active: boolean) => React.CSSProperties;
}) {
  const { pathname } = useLocation();

  return (
    <nav aria-label={t('Workspace')}>
      <ul className="sidebar-nav">
        {items.map((item) => {
          const active = isNavItemActive(item, pathname, rootPath);
          return (
            <li key={item.path} className="sidebar-nav-item">
              <Link
                to={item.path}
                className={`sidebar-nav-link ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={onNavigate}
                style={linkStyle?.(active)}
              >
                <i className={item.icon} aria-hidden="true"></i>
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
