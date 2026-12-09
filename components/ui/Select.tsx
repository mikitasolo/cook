'use client';

import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useField } from './Field';
import { fieldClassName } from './fieldStyles';
import { Icon } from './Icon';

/**
 * A native select, styled. Native on purpose: on a phone it opens the system
 * picker, which beats any custom listbox for reach and accessibility.
 */
export function Select({ className, children, ...rest }: ComponentProps<'select'>) {
  const field = useField();
  return (
    <div className="relative">
      <select
        {...rest}
        {...(field && {
          id: field.id,
          'aria-describedby': field.describedBy,
          'aria-invalid': field.invalid || undefined,
        })}
        className={fieldClassName(
          Boolean(field?.invalid),
          `h-11 appearance-none pr-10 ${className ?? ''}`
        )}
      >
        {children}
      </select>
      <Icon
        icon={ChevronDown}
        size="sm"
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
      />
    </div>
  );
}
