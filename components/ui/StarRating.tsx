'use client';

import { Star } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';

const LABELS = ['Not great', 'Okay', 'Good', 'Very good', 'Loved it'];

interface StarRatingProps {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
}

/**
 * Pick 1–5 stars, or none. A WAI-ARIA radio group: one Tab stop, arrows move
 * and select, picking the selected star again clears it.
 */
export function StarRating({ value, onChange, label }: StarRatingProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusIndex = (value ?? 1) - 1;

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? Math.min(4, index + 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? Math.max(0, index - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 4
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(next + 1);
    refs.current[next]?.focus();
  };

  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label={label} className="flex">
        {LABELS.map((starLabel, index) => {
          const n = index + 1;
          const filled = value !== null && n <= value;
          return (
            <button
              key={n}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={value === n}
              aria-label={`${n} of 5, ${starLabel.toLowerCase()}`}
              tabIndex={index === focusIndex ? 0 : -1}
              onClick={() => onChange(value === n ? null : n)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className="inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-2"
            >
              <Star
                size={28}
                strokeWidth={1.5}
                aria-hidden
                className={cn(filled ? 'fill-star text-star' : 'text-line-strong')}
              />
            </button>
          );
        })}
      </div>
      <span className="text-sm text-muted" aria-hidden>
        {value ? LABELS[value - 1] : 'No rating'}
      </span>
    </div>
  );
}

/** A rating shown, not picked: "★ 4.3" with a full text alternative. */
export function RatingBadge({ rating, count }: { rating: number; count?: number }) {
  const text = `Rated ${rating.toFixed(1)} out of 5${count ? ` from ${count} ${count === 1 ? 'rating' : 'ratings'}` : ''}`;
  return (
    <span className="inline-flex items-center gap-1" title={text}>
      <Star size={16} strokeWidth={1.5} aria-hidden className="fill-star text-star" />
      <span aria-hidden>{rating.toFixed(1)}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** Five stars for a single entry's rating. */
export function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex" role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={14}
          strokeWidth={1.5}
          aria-hidden
          className={cn(n <= value ? 'fill-star text-star' : 'text-line-strong')}
        />
      ))}
    </span>
  );
}
