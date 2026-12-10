'use client';

import { BookOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useT } from '@/lib/i18n/client';
import { listSavedRecipes, type SavedRecipe } from '@/lib/offline/saved';

/**
 * The recipes kept on this device, read from the Cache API, for the /offline
 * page. Plain links (full page loads): offline, the service worker answers them
 * from its cache.
 */
export function SavedRecipes() {
  const t = useT();
  const [saved, setSaved] = useState<SavedRecipe[] | null>(null);

  useEffect(() => {
    listSavedRecipes()
      .catch(() => [])
      .then(setSaved);
  }, []);

  if (saved === null) return null;
  return (
    <section aria-labelledby="saved-recipes" className="mt-6">
      <h2 id="saved-recipes" className="text-sm font-semibold text-muted">
        {t('offline.saved')}
      </h2>
      {saved.length === 0 ? (
        <p className="mt-2 text-sm">{t('offline.none')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {saved.map((recipe) => (
            <li key={recipe.path}>
              <a
                href={recipe.path}
                className="flex items-center gap-2 py-2.5 font-medium [overflow-wrap:anywhere] hover:text-accent"
              >
                <Icon icon={BookOpen} size="sm" className="shrink-0 text-muted" />
                {recipe.title || t('offline.untitled')}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
