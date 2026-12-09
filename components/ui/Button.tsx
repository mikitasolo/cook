import type { LucideIcon } from 'lucide-react';
import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon, type IconSize } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-soft';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-ink shadow-card hover:bg-accent-hover',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  danger: 'bg-danger text-accent-ink hover:bg-danger-hover',
  'danger-soft': 'bg-danger-soft text-danger hover:bg-danger-soft/70',
};

const SIZES: Record<ButtonSize, { box: string; icon: IconSize }> = {
  sm: { box: 'h-9 gap-1.5 px-3 text-sm', icon: 'sm' },
  md: { box: 'h-10 gap-2 px-4 text-sm', icon: 'sm' },
  lg: { box: 'h-11 gap-2 px-5 text-base', icon: 'md' },
};

/** The class names of a button, for a link that looks like one. */
export function buttonClassName({
  variant = 'primary',
  size = 'lg',
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    'inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap select-none',
    'transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size].box,
    className
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** Shows a spinner and blocks clicks; pair with a pending label ("Saving…"). */
  pending?: boolean;
  children: ReactNode;
}

/** A labelled button. `type="button"` unless you say `type="submit"`. */
export function Button({
  variant = 'primary',
  size = 'lg',
  icon,
  pending = false,
  type = 'button',
  className,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  const iconSize = SIZES[size].icon;
  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={buttonClassName({ variant, size, className })}
      {...rest}
    >
      {pending ? (
        <Icon icon={LoaderCircle} size={iconSize} className="animate-spin" />
      ) : (
        icon && <Icon icon={icon} size={iconSize} />
      )}
      {children}
    </button>
  );
}
