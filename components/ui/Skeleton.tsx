import { cn } from '@/lib/cn';

/** A placeholder block while content loads. Skeletons mirror the layout they stand in for. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-skeleton bg-surface-2 rounded-md', className)} />;
}
