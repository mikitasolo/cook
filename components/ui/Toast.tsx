'use client';

import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n/client';
import { Icon } from './Icon';

type ToastTone = 'success' | 'error';

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastApi {
  /** Shows a short message; one optional action (e.g. Undo). Lasts 4s, 8s with an action. */
  showToast: (message: string, options?: { tone?: ToastTone; action?: ToastAction }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
const MAX_TOASTS = 3;

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>');
  return api;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback<ToastApi['showToast']>(
    (message, { tone = 'success', action } = {}) => {
      const id = nextId.current++;
      // The same message again replaces the earlier one (with a fresh timer)
      // instead of stacking copies; toasts with an action are never merged.
      setToasts((current) =>
        [
          ...current.filter(
            (toast) => action || toast.action || toast.message !== message || toast.tone !== tone
          ),
          { id, message, tone, action },
        ].slice(-MAX_TOASTS)
      );
      setTimeout(() => dismiss(id), action ? 8000 : 4000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex w-full max-w-sm animate-toast-in items-center gap-3 rounded-lg border border-line bg-surface py-2.5 pr-2 pl-3.5 text-sm shadow-pop"
          >
            <Icon
              icon={toast.tone === 'error' ? CircleAlert : CircleCheck}
              size="md"
              className={cn('shrink-0', toast.tone === 'error' ? 'text-danger' : 'text-success')}
            />
            <span className="min-w-0 flex-1">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
                className="rounded-md px-2 py-1 font-semibold text-accent hover:bg-accent-soft"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label={t('ui.dismiss')}
              onClick={() => dismiss(toast.id)}
              className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-2"
            >
              <Icon icon={X} size="sm" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
