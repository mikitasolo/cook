'use client';

import { Bookmark, Heart, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { setRecipeMarkAction } from '@/app/(app)/recipes/markActions';
import { IconButton } from '@/components/ui/IconButton';
import { useToast } from '@/components/ui/Toast';
import type { RecipeMarkKind } from '@/db/schema';
import { useT } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/messages/en';

const BUTTONS: { kind: RecipeMarkKind; icon: LucideIcon; label: MessageKey; done: MessageKey }[] = [
  { kind: 'favorite', icon: Heart, label: 'mark.favorite.toggle', done: 'mark.favorite.done' },
  { kind: 'want', icon: Bookmark, label: 'mark.want', done: 'mark.want.done' },
];

/**
 * The caller's own marks on a recipe, as two toggle buttons. Flips at once and
 * puts it back if the server refuses. Nobody else sees these marks.
 */
export function RecipeMarks({
  recipeId,
  initial,
}: {
  recipeId: string;
  initial: RecipeMarkKind[];
}) {
  const [marks, setMarks] = useState<RecipeMarkKind[]>(initial);
  // Kinds being saved: each mark saves on its own, one change at a time.
  const saving = useRef(new Set<RecipeMarkKind>());
  const { showToast } = useToast();
  const t = useT();

  const setKind = (kind: RecipeMarkKind, on: boolean) =>
    setMarks((current) =>
      on
        ? current.includes(kind)
          ? current
          : [...current, kind]
        : current.filter((k) => k !== kind)
    );

  async function toggle(kind: RecipeMarkKind, done: MessageKey) {
    // The button keeps focus instead of being disabled while it saves.
    if (saving.current.has(kind)) return;
    saving.current.add(kind);
    const on = !marks.includes(kind);
    setKind(kind, on);
    try {
      const result = await setRecipeMarkAction(recipeId, kind, on);
      if ('error' in result) {
        setKind(kind, !on);
        showToast(result.error, { tone: 'error' });
      } else {
        setKind(kind, result.marks.includes(kind));
        if (on) showToast(t(done));
      }
    } catch {
      setKind(kind, !on);
      showToast(t('common.networkError'), { tone: 'error' });
    } finally {
      saving.current.delete(kind);
    }
  }

  return (
    <div className="flex gap-2" role="group" aria-label={t('mark.group')}>
      {BUTTONS.map(({ kind, icon, label, done }) => {
        const on = marks.includes(kind);
        return (
          <IconButton
            key={kind}
            icon={icon}
            label={t(label)}
            variant="secondary"
            aria-pressed={on}
            onClick={() => void toggle(kind, done)}
            // Variants, not plain classes: they come later in the CSS, so they
            // win over IconButton's own colours.
            className="aria-pressed:border-accent aria-pressed:text-accent aria-pressed:[&_svg]:fill-current"
          />
        );
      })}
    </div>
  );
}
