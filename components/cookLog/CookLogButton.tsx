'use client';

import { ChefHat } from 'lucide-react';
import { useState } from 'react';
import { addCookLogAction } from '@/app/(app)/recipes/cookLogActions';
import { Button } from '@/components/ui/Button';
import { CookLogDialog } from './CookLogDialog';
import { useT } from '@/lib/i18n/client';

export function CookLogButton({ recipeId }: { recipeId: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="md" icon={ChefHat} onClick={() => setOpen(true)}>
        {t('cooklog.button')}
      </Button>
      <CookLogDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('cooklog.button')}
        submitLabel={t('cooklog.submit')}
        successMessage={t('cooklog.added')}
        onSave={(input) => addCookLogAction(recipeId, input)}
      />
    </>
  );
}
