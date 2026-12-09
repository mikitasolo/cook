'use client';

import { createContext, useContext, useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface FieldContextValue {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Inside a Field: the id, description and invalid state its control must carry. */
export function useField(): FieldContextValue | null {
  return useContext(FieldContext);
}

interface FieldProps {
  label: string;
  help?: ReactNode;
  error?: string | null;
  /** Hide the label visually (it still names the control). */
  hideLabel?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * A label, optional help and error around one control (`Input`, `Textarea`,
 * `Select`), wired up for assistive tech: the control gets the id, is
 * described by help and error, and is marked invalid while there's an error.
 */
export function Field({ label, help, error, hideLabel, className, children }: FieldProps) {
  const id = useId();
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cn('flex flex-col', className)}>
        <label htmlFor={id} className={cn('mb-1.5 text-sm font-medium', hideLabel && 'sr-only')}>
          {label}
        </label>
        {help && (
          <p id={helpId} className="-mt-0.5 mb-2 text-sm text-muted">
            {help}
          </p>
        )}
        {children}
        {error && (
          <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}
