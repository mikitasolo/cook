import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from './Icon';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  tone?: 'default' | 'error';
  className?: string;
}

/** Every empty page, list or search; also a failed read (`tone="error"` with a Try again action). */
export function EmptyState({
  icon,
  title,
  children,
  actions,
  tone = 'default',
  className,
}: EmptyStateProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={cn(
        'flex flex-col items-center rounded-xl border border-dashed border-line-strong px-6 py-12 text-center',
        className
      )}
    >
      <span
        className={cn(
          'mb-4 inline-flex size-14 items-center justify-center rounded-full',
          tone === 'error' ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent'
        )}
      >
        <Icon icon={icon} size="lg" />
      </span>
      <h2 className="text-xl">{title}</h2>
      {children && <div className="mt-2 max-w-sm text-muted">{children}</div>}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-3">{actions}</div>}
    </div>
  );
}
