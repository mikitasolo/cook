'use client';

import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useField } from './Field';
import { fieldClassName } from './fieldStyles';

/** A text field. Inside a `Field` it takes the field's id, description and error state. */
export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const field = useField();
  return (
    <input
      id={field?.id}
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid || undefined}
      className={fieldClassName(Boolean(field?.invalid), `h-11 ${className ?? ''}`)}
      {...rest}
    />
  );
}

/** A multi-line text field that grows with its content where the browser supports it. */
export function Textarea({
  className,
  rows = 4,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const field = useField();
  return (
    <textarea
      id={field?.id}
      rows={rows}
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid || undefined}
      className={fieldClassName(
        Boolean(field?.invalid),
        `field-sizing-content min-h-24 py-2.5 leading-6 ${className ?? ''}`
      )}
      {...rest}
    />
  );
}
