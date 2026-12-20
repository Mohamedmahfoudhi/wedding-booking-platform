import { useEffect } from 'react';

/**
 * Applies the wedding brand (body.brand-public) while a public, couple or
 * account page is shown. It sits on <body> so dialogs and overlays, which
 * render outside the page, get it too. Back-office layouts don't use it.
 */
export function useBrandTheme(): void {
  useEffect(() => {
    document.body.classList.add('brand-public');
    return () => document.body.classList.remove('brand-public');
  }, []);
}
