import { cn } from '@/lib/cn';

/**
 * The look shared by text fields and selects. 16px text below `sm`: iOS zooms
 * the page into any smaller field on focus.
 */
export function fieldClassName(invalid: boolean, className?: string) {
  return cn(
    'block w-full rounded-md border bg-surface px-3 text-base text-ink sm:text-sm',
    'placeholder:text-muted/70 transition-[border-color,box-shadow] duration-150',
    'focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20',
    'disabled:cursor-not-allowed disabled:opacity-60',
    invalid ? 'border-danger' : 'border-line-strong hover:border-muted/60',
    className
  );
}
