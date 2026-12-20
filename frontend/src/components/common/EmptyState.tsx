import { ReactNode } from 'react';

/** Consistent "nothing here yet" block: icon, one line of explanation, optional action. */
export default function EmptyState({
  icon,
  title,
  message,
  action,
}: {
  icon: string;
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="dashboard-empty" style={{ padding: '2.5rem 1rem' }}>
      <div className="dashboard-empty-icon" aria-hidden="true">
        <i className={icon} />
      </div>
      {title && <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-color)' }}>{title}</h3>}
      <p>{message}</p>
      {action}
    </div>
  );
}
