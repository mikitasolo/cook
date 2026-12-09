import { cn } from '@/lib/cn';

/** The mark: a bowl with two curls of steam. Same drawing as app/icon.svg. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn('size-8', className)}>
      <rect width="32" height="32" rx="9" className="fill-accent" />
      <path d="M6.5 15.5h19a9.5 9.5 0 0 1-19 0Z" className="fill-accent-ink" />
      <path
        d="M12.5 11.5c0-1.6 1.6-1.6 1.6-3.2M17.5 11.5c0-1.6 1.6-1.6 1.6-3.2"
        className="stroke-accent-ink"
        strokeWidth="1.7"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/** Mark + wordmark, as in the app header. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-serif text-xl font-semibold tracking-tight">Cook</span>
    </span>
  );
}
