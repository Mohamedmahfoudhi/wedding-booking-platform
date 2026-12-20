/** Public reviewer name: first name and last initial ("Sarah B."), never the full surname. */
import { t } from '../i18n';
export function reviewerName(client?: { firstName?: string | null; lastName?: string | null } | null): string {
  const first = client?.firstName?.trim();
  const initial = client?.lastName?.trim().charAt(0);
  if (!first) return t('WeddingBook client');
  return initial ? `${first} ${initial.toUpperCase()}.` : first;
}
