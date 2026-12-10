'use client';

import type { LucideIcon } from 'lucide-react';
import { Check } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/cn';
import { Icon } from './Icon';

export type MenuEntry =
  | { kind: 'item'; label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean }
  | { kind: 'radio'; label: string; checked: boolean; onSelect: () => void }
  | { kind: 'label'; label: string }
  | { kind: 'separator' };

interface MenuProps {
  /** The trigger's accessible name. */
  label: string;
  /** What the trigger shows. */
  trigger: ReactNode;
  /** Shown above the items, outside the menu's keyboard order (e.g. who's signed in). */
  header?: ReactNode;
  entries: MenuEntry[];
  align?: 'start' | 'end';
  triggerClassName?: string;
}

/** The least room, in px, the open panel keeps from the screen's edges. */
const VIEWPORT_GAP = 8;

/**
 * A WAI-ARIA menu button. Enter, Space or ↓ open it on the first item, ↑ on
 * the last; arrows (wrapping), Home and End move; Escape and Tab close;
 * choosing an item closes and returns focus to the trigger before acting.
 */
export function Menu({
  label,
  trigger,
  header,
  entries,
  align = 'end',
  triggerClassName,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  // The side the panel hangs from: `align`, flipped when that side would run
  // it off the screen (an "end" menu whose trigger sits near the left edge).
  const [side, setSide] = useState(align);
  const menuId = useId();

  const actionable = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.kind === 'item' || entry.kind === 'radio');

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (open) itemRefs.current[actionable[active]?.index]?.focus();
  }, [open, active]); // eslint-disable-line react-hooks/exhaustive-deps -- actionable is derived from entries

  useLayoutEffect(() => {
    if (!open) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (side === 'end' && rect.left < VIEWPORT_GAP) setSide('start');
    else if (side === 'start' && rect.right > window.innerWidth - VIEWPORT_GAP) setSide('end');
  }, [open, side]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, close]);

  const openAt = (position: 'first' | 'last') => {
    setActive(position === 'first' ? 0 : actionable.length - 1);
    setSide(align);
    setOpen(true);
  };

  const onTriggerKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openAt('first');
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openAt('last');
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent) => {
    const count = actionable.length;
    const moves: Record<string, () => number> = {
      ArrowDown: () => (active + 1) % count,
      ArrowUp: () => (active - 1 + count) % count,
      Home: () => 0,
      End: () => count - 1,
    };
    if (moves[event.key]) {
      event.preventDefault();
      setActive(moves[event.key]());
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  const choose = (onSelect: () => void) => {
    close(true);
    onSelect();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close(false) : openAt('first'))}
        onKeyDown={onTriggerKeyDown}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={panelRef}
          className={cn(
            'absolute top-full z-30 mt-2 max-w-[calc(100vw-1rem)] min-w-56 rounded-lg border border-line bg-surface p-1.5 shadow-pop',
            side === 'end' ? 'right-0' : 'left-0'
          )}
        >
          {header && <div className="px-3 pt-2 pb-2.5">{header}</div>}
          <div id={menuId} role="menu" aria-label={label} onKeyDown={onMenuKeyDown}>
            {entries.map((entry, index) => {
              if (entry.kind === 'separator') {
                return <div key={index} role="separator" className="my-1.5 h-px bg-line" />;
              }
              if (entry.kind === 'label') {
                return (
                  <div
                    key={index}
                    role="presentation"
                    className="px-3 pt-2 pb-1 text-xs font-medium text-muted"
                  >
                    {entry.label}
                  </div>
                );
              }
              const position = actionable.findIndex((a) => a.index === index);
              return (
                <button
                  key={index}
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  type="button"
                  role={entry.kind === 'radio' ? 'menuitemradio' : 'menuitem'}
                  aria-checked={entry.kind === 'radio' ? entry.checked : undefined}
                  tabIndex={position === active ? 0 : -1}
                  onClick={() => choose(entry.onSelect)}
                  onPointerMove={() => setActive(position)}
                  className={cn(
                    'flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-medium outline-hidden',
                    'focus-visible:bg-surface-2',
                    entry.kind === 'item' && entry.danger ? 'text-danger' : 'text-ink'
                  )}
                >
                  {entry.kind === 'item' && entry.icon && <Icon icon={entry.icon} size="md" />}
                  {entry.kind === 'radio' && (
                    <span className="inline-flex size-[18px] items-center justify-center">
                      {entry.checked && <Icon icon={Check} size="md" />}
                    </span>
                  )}
                  {entry.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
