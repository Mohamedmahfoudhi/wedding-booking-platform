/**
 * PrimeIcons class for a category's stored icon. Admins may store
 * "pi pi-camera", "pi-camera" or just "camera"; all render the same.
 */
export function categoryIconClass(icon?: string | null): string {
  const value = icon?.trim();
  if (!value) return 'pi pi-tag';
  if (value.startsWith('pi ')) return value;
  if (value.startsWith('pi-')) return `pi ${value}`;
  return `pi pi-${value}`;
}
