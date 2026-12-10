'use client';

import type { ComponentProps } from 'react';
import { useField } from './Field';
import { fieldClassName } from './fieldStyles';

/**
 * A text field. Inside a `Field` it takes the field's id, description and
 * error state, and those always win over the same props passed in, so a
 * caller can't unhook the label by accident.
 */
export function Input({ className, ...rest }: ComponentProps<'input'>) {
  const field = useField();
  return (
    <input
      {...rest}
      {...(field && {
        id: field.id,
        'aria-describedby': field.describedBy,
        'aria-invalid': field.invalid || undefined,
      })}
      className={fieldClassName(Boolean(field?.invalid), `h-11 ${className ?? ''}`)}
    />
  );
}

/** A multi-line text field that grows with its content where the browser supports it. */
export function Textarea({ className, rows = 4, ...rest }: ComponentProps<'textarea'>) {
  const field = useField();
  return (
    <textarea
      rows={rows}
      {...rest}
      {...(field && {
        id: field.id,
        'aria-describedby': field.describedBy,
        'aria-invalid': field.invalid || undefined,
      })}
      className={fieldClassName(
        Boolean(field?.invalid),
        `field-sizing-content ${className?.includes('min-h-') ? '' : 'min-h-24'} py-2.5 leading-6 ${className ?? ''}`
      )}
    />
  );
}
