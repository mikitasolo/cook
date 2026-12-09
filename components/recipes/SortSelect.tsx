'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Select } from '@/components/ui/Select';
import type { RecipeSort } from '@/lib/recipes/data';

const LABELS: Record<RecipeSort, string> = {
  recent: 'Recently added',
  name: 'Name',
  cooked: 'Recently cooked',
  rating: 'Rating',
};

/** Changes the cookbook's sort in the URL, keeping the tag filter. */
export function SortSelect({ value }: { value: RecipeSort }) {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <div className="w-44">
      <Select
        aria-label="Sort recipes"
        value={value}
        onChange={(event) => {
          const next = new URLSearchParams(params.toString());
          if (event.target.value === 'recent') next.delete('sort');
          else next.set('sort', event.target.value);
          const query = next.toString();
          router.replace(`${window.location.pathname}${query ? `?${query}` : ''}` as Route, {
            scroll: false,
          });
        }}
        className="h-10"
      >
        {(Object.keys(LABELS) as RecipeSort[]).map((sort) => (
          <option key={sort} value={sort}>
            {LABELS[sort]}
          </option>
        ))}
      </Select>
    </div>
  );
}
