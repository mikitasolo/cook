'use client';

import { useId, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/Input';
import { parseIngredientLine } from '@/lib/recipes/parseIngredients';
import type { IngredientLine } from '@/lib/recipes/types';
import { useT } from '@/lib/i18n/client';

type Item = Extract<IngredientLine, { kind: 'item' }>;
type Parts = Pick<Item, 'quantity' | 'unit' | 'name' | 'note'>;

/** An ingredient written out the way a person would type it: "2 tbsp sugar, sifted". */
export function composeIngredient(line: Parts): string {
  const head = [line.quantity, line.unit, line.name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');
  const note = line.note?.trim();
  return note ? `${head}, ${note}` : head;
}

/** How Cook understood a line, for the quiet read-out: "250 g · творог · sifted". */
export function describeIngredient(line: Parts): string {
  return [[line.quantity, line.unit].filter((p) => p?.trim()).join(' '), line.name, line.note]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' · ');
}

interface IngredientFieldProps {
  line: Item;
  index: number;
  error?: string;
  onChange: (patch: Partial<Item>) => void;
  onPaste: (event: ClipboardEvent<HTMLInputElement>) => void;
  /** Enter on a filled line: add the next one and move there. */
  onEnter: () => void;
  /** Backspace on an empty line: remove it. */
  onBackspaceEmpty: () => void;
}

/**
 * One text field per ingredient. The line is parsed as it's typed (so a save
 * never misses it) and the read-out below follows it. It isn't held back until
 * the field is left: appearing then would push the next control down between a
 * tap's press and release, and the tap would miss.
 * Text only goes back into the field when it is mounted, never while typing, so
 * a name that holds a comma isn't re-split under the cursor.
 */
export function IngredientField({
  line,
  index,
  error,
  onChange,
  onPaste,
  onEnter,
  onBackspaceEmpty,
}: IngredientFieldProps) {
  const [text, setText] = useState(() => composeIngredient(line));
  const readoutId = useId();
  const t = useT();
  const showReadout = text.trim() !== '' && Boolean(line.quantity || line.unit || line.note);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (text.trim()) onEnter();
    } else if (event.key === 'Backspace' && text.trim() === '') {
      event.preventDefault();
      onBackspaceEmpty();
    }
  };

  return (
    <div>
      <Input
        data-line-id={line.id}
        aria-label={t('form.ingredientN', { n: index + 1 })}
        aria-invalid={error ? true : undefined}
        aria-describedby={showReadout ? readoutId : undefined}
        placeholder={index === 0 ? t('form.ingredientPlaceholder') : undefined}
        enterKeyHint="next"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const parsed = parseIngredientLine(e.target.value);
          onChange({
            quantity: parsed.quantity ?? '',
            unit: parsed.unit ?? '',
            name: parsed.name,
            note: parsed.note ?? '',
          });
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        className={error ? 'border-danger' : undefined}
      />
      {showReadout && (
        <p id={readoutId} className="mt-1 truncate px-1 text-sm text-muted">
          {describeIngredient(line)}
        </p>
      )}
    </div>
  );
}
