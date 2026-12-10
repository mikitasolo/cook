'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n/client';
import { IconButton } from './IconButton';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons pinned at the bottom: Cancel first, then the primary action. */
  footer?: ReactNode;
  /** While true, Escape, the backdrop and the close button do nothing. */
  busy?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const WIDTHS = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg' } as const;

/**
 * Every dialog. Built on the native modal `<dialog>`: the browser traps focus,
 * makes the page behind inert, closes on Escape and returns focus to the
 * opener. Put `autoFocus` on the control that should take focus first.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  busy = false,
  size = 'md',
}: DialogProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault(); // the parent owns `open`
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose(); // a click on the backdrop
      }}
      className={cn(
        'm-auto w-[calc(100%-2rem)] rounded-xl border border-line bg-surface p-0 text-ink shadow-pop',
        'max-h-[calc(100dvh-2rem)] backdrop:bg-transparent open:flex open:flex-col',
        WIDTHS[size]
      )}
    >
      <div className="flex items-start gap-4 px-6 pt-5">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-xl">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="mt-1 text-sm text-muted">
              {description}
            </p>
          )}
        </div>
        <IconButton
          icon={X}
          label={t('ui.close')}
          size="sm"
          onClick={onClose}
          disabled={busy}
          className="-mr-2"
        />
      </div>
      {children && <div className="overflow-y-auto px-6 pt-4 pb-2">{children}</div>}
      {footer && <div className="flex justify-end gap-3 px-6 pt-4 pb-5">{footer}</div>}
      {!footer && <div className="pb-5" />}
    </dialog>
  );
}
