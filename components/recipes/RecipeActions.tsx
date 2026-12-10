'use client';

import { Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { useState, useTransition } from 'react';
import { deleteRecipeAction } from '@/app/(app)/recipes/actions';
import { Button, buttonClassName } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/ui/Toast';
import { useT } from '@/lib/i18n/client';

/** Edit and Delete, for the cookbook's owner and editors. */
export function RecipeActions({ recipeId, title }: { recipeId: string; title: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const { showToast } = useToast();
  const t = useT();

  return (
    <div className="flex gap-2">
      <Link
        href={`/recipes/${recipeId}/edit` as Route}
        className={buttonClassName({ variant: 'secondary', size: 'md' })}
      >
        <Icon icon={Pencil} size="sm" />
        {t('common.edit')}
      </Link>
      <Button variant="danger-soft" size="md" icon={Trash2} onClick={() => setConfirming(true)}>
        {t('common.delete')}
      </Button>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        busy={pending}
        size="sm"
        title={t('recipe.deleteTitle')}
        description={t('recipe.deleteBody', { title })}
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={() => setConfirming(false)}
              disabled={pending}
              autoFocus
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              size="md"
              pending={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteRecipeAction(recipeId);
                  if (result?.error) {
                    setConfirming(false);
                    showToast(result.error, { tone: 'error' });
                  }
                })
              }
            >
              {pending ? t('common.deleting') : t('recipe.deleteButton')}
            </Button>
          </>
        }
      />
    </div>
  );
}
