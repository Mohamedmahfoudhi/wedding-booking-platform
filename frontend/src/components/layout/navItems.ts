export interface WorkspaceNavItem {
  label: string;
  icon: string;
  path: string;
}

/** Active when on the item's page or one of its sub-pages; the root item only matches exactly. */
export function isNavItemActive(item: WorkspaceNavItem, pathname: string, rootPath: string) {
  if (item.path === rootPath) return pathname === rootPath;
  return pathname === item.path || pathname.startsWith(`${item.path}/`);
}

export function activeNavLabel(items: WorkspaceNavItem[], pathname: string, rootPath: string) {
  return items.find((item) => isNavItemActive(item, pathname, rootPath))?.label;
}
