'use client';

import { X } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { Icon } from '@/components/ui/Icon';
import { fieldClassName } from '@/components/ui/fieldStyles';
import { normalizeTag, TAG_LENGTH_MAX, TAG_MAX } from '@/lib/recipes/search';
import { useT } from '@/lib/i18n/client';

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  /** Tags already used in this cookbook, offered as you type (native datalist). */
  suggestions: string[];
  error?: string;
}

/**
 * Free tags as chips. Enter or a comma adds what's typed; Backspace in an
 * empty field removes the last one; each chip has its own remove button.
 */
export function TagInput({ value, onChange, suggestions, error }: TagInputProps) {
  const [text, setText] = useState('');
  const id = useId();
  const t = useT();
  const full = value.length >= TAG_MAX;

  const add = (raw: string) => {
    const tags = raw.split(',').map(normalizeTag).filter(Boolean);
    const next = [...new Set([...value, ...tags])].slice(0, TAG_MAX);
    if (next.length !== value.length) onChange(next);
    setText('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === 'Enter' || event.key === ',') && text.trim()) {
      event.preventDefault();
      add(text);
    } else if (event.key === 'Enter') {
      event.preventDefault(); // never submit the whole recipe from here
    } else if (event.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {t('recipe.tags')}
      </label>
      <p id={`${id}-help`} className="-mt-0.5 mb-2 text-sm text-muted">
        {t('tags.help')}
      </p>
      <div
        className={fieldClassName(
          Boolean(error),
          'flex min-h-11 flex-wrap items-center gap-1.5 py-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20'
        )}
      >
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-0.5 pr-1 pl-2.5 text-sm text-accent"
          >
            {tag}
            <button
              type="button"
              aria-label={t('tags.remove', { tag })}
              onClick={() => onChange(value.filter((t) => t !== tag))}
              className="inline-flex size-6 items-center justify-center rounded-full hover:bg-accent/15"
            >
              <Icon icon={X} size="xs" />
            </button>
          </span>
        ))}
        <input
          id={id}
          list={`${id}-suggestions`}
          value={text}
          onChange={(e) =>
            e.target.value.endsWith(',') ? add(e.target.value) : setText(e.target.value)
          }
          onKeyDown={onKeyDown}
          onBlur={() => text.trim() && add(text)}
          disabled={full}
          maxLength={TAG_LENGTH_MAX}
          placeholder={full ? t('tags.full', { max: TAG_MAX }) : value.length ? '' : t('tags.add')}
          aria-describedby={`${id}-help${error ? ` ${id}-error` : ''}`}
          aria-invalid={error ? true : undefined}
          className="min-w-24 flex-1 bg-transparent py-1 text-base outline-hidden sm:text-sm"
        />
        <datalist id={`${id}-suggestions`}>
          {suggestions
            .filter((tag) => !value.includes(tag))
            .map((tag) => (
              <option key={tag} value={tag} />
            ))}
        </datalist>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
