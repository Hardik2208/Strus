import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';

import type { DashboardPerspective } from '../types/event.types';

/**
 * Derives the active dashboard perspective from router state (with the
 * existing role preference as a fallback). This keeps low-level event code
 * free of `window.location` reads.
 */
export function useDashboardPerspective(): DashboardPerspective {
  const { pathname } = useLocation();

  return useMemo(() => {
    if (pathname.includes('/professional')) return 'professional';
    if (pathname.includes('/client')) return 'client';

    return localStorage.getItem('strus_dashboard_role') === 'professional'
      ? 'professional'
      : 'client';
  }, [pathname]);
}
