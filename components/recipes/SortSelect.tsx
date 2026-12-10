'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Select } from '@/components/ui/Select';
import { useT } from '@/lib/i18n/client';
import type { RecipeSort } from '@/lib/recipes/data';

const SORTS: RecipeSort[] = ['recent', 'name', 'cooked', 'rating'];

/** Changes the cookbook's sort in the URL, keeping the tag filter. */
export function SortSelect({ value }: { value: RecipeSort }) {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  return (
    <div className="w-44">
      <Select
        aria-label={t('sort.label')}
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
        {SORTS.map((sort) => (
          <option key={sort} value={sort}>
            {t(`sort.${sort}`)}
          </option>
        ))}
      </Select>
    </div>
  );
}
