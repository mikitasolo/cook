'use client';

import { ArrowDown, ArrowUp, EllipsisVertical, GripVertical, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n/client';

interface LineListProps<T extends { id: string }> {
  lines: T[];
  onChange: (lines: T[]) => void;
  /** Names a line for screen readers and menus ("Ingredient 3", "Step 2"). */
  describe: (line: T, index: number) => string;
  renderLine: (line: T, index: number) => ReactNode;
  /** Extra items at the top of a row's menu (e.g. "Edit parts"). */
  extraEntries?: (line: T, index: number) => MenuEntry[];
}

export function moveLine<T>(lines: T[], from: number, to: number): T[] {
  if (to < 0 || to >= lines.length || from === to) return lines;
  const next = [...lines];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * An ordered list of editable lines. Reorder by dragging the handle (pointer),
 * by ↑ / ↓ on the focused handle (keyboard, announced), or from the row's menu
 * (touch: native drag and drop doesn't work on phones).
 */
export function LineList<T extends { id: string }>({
  lines,
  onChange,
  describe,
  renderLine,
  extraEntries,
}: LineListProps<T>) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const t = useT();

  const move = (from: number, to: number, focusHandle = false) => {
    if (to < 0 || to >= lines.length) return;
    const line = lines[from];
    onChange(moveLine(lines, from, to));
    setAnnouncement(
      t('lines.moved', { name: describe(line, from), n: to + 1, total: lines.length })
    );
    if (focusHandle) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-handle="${line.id}"]`)?.focus()
      );
    }
  };

  return (
    <>
      <ol className="space-y-2">
        {lines.map((line, index) => (
          <li
            key={line.id}
            onDragOver={(event) => {
              if (dragging === null) return;
              event.preventDefault();
              setOver(index);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragging !== null) move(dragging, index);
              setDragging(null);
              setOver(null);
            }}
            className={cn(
              'flex items-start gap-1.5 rounded-lg transition-colors',
              dragging === index && 'opacity-50',
              over === index && dragging !== index && 'bg-accent-soft/60'
            )}
          >
            <button
              type="button"
              draggable
              data-handle={line.id}
              aria-label={t('lines.reorder', { name: describe(line, index) })}
              title={t('lines.drag')}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                setDragging(index);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault();
                  move(index, index + (event.key === 'ArrowUp' ? -1 : 1), true);
                }
              }}
              className="mt-2.5 hidden size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted hover:bg-surface-2 active:cursor-grabbing sm:inline-flex"
            >
              <Icon icon={GripVertical} size="sm" />
            </button>
            <div className="min-w-0 flex-1">{renderLine(line, index)}</div>
            <Menu
              label={t('lines.actions', { name: describe(line, index) })}
              trigger={<Icon icon={EllipsisVertical} size="md" />}
              triggerClassName="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-2"
              entries={[
                ...(extraEntries?.(line, index) ?? []),
                ...(index > 0
                  ? [
                      {
                        kind: 'item' as const,
                        label: t('lines.moveUp'),
                        icon: ArrowUp,
                        onSelect: () => move(index, index - 1),
                      },
                    ]
                  : []),
                ...(index < lines.length - 1
                  ? [
                      {
                        kind: 'item' as const,
                        label: t('lines.moveDown'),
                        icon: ArrowDown,
                        onSelect: () => move(index, index + 1),
                      },
                    ]
                  : []),
                ...(lines.length > 1 ? [{ kind: 'separator' as const }] : []),
                {
                  kind: 'item' as const,
                  label: t('common.remove'),
                  icon: Trash2,
                  danger: true,
                  onSelect: () => onChange(lines.filter((_, i) => i !== index)),
                },
              ]}
            />
          </li>
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
