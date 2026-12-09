import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from './Icon';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: LucideIcon;
  /** What it does, for screen readers and the tooltip. Required: an icon alone has no name. */
  label: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'ghost' | 'secondary';
}

const BOX = { sm: 'size-8', md: 'size-10', lg: 'size-11' } as const;

export function IconButton({
  icon,
  label,
  size = 'md',
  variant = 'ghost',
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md text-ink transition-colors duration-150',
        'disabled:pointer-events-none disabled:opacity-50',
        variant === 'ghost'
          ? 'hover:bg-surface-2'
          : 'border border-line-strong bg-surface hover:bg-surface-2',
        BOX[size],
        className
      )}
      {...rest}
    >
      <Icon icon={icon} size="md" />
    </button>
  );
}
