'use client';

import { useEffect } from 'react';
import { clearOfflineData } from '@/lib/offline/client';

/**
 * Wipes the recipes kept for offline, and the service worker, as soon as the
 * sign-in page shows (COOK-23). Every way out of a session lands there:
 * signing out, deleting the account, a session that ended elsewhere. Renders
 * nothing.
 */
export function ClearOfflineData() {
  useEffect(() => {
    void clearOfflineData();
  }, []);
  return null;
}
