'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/Skeleton';

/** The token is in the URL fragment, which only the browser has: never render this on the server. */
export const UnsubscribeLoader = dynamic(() => import('./Unsubscribe'), {
  ssr: false,
  loading: () => (
    <div aria-busy className="space-y-3">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="mt-4 h-11 w-full" />
    </div>
  ),
});
