'use client';

import { ChefHat } from 'lucide-react';
import { useState } from 'react';
import { addCookLogAction } from '@/app/(app)/recipes/cookLogActions';
import { Button } from '@/components/ui/Button';
import { CookLogDialog } from './CookLogDialog';

export function CookLogButton({ recipeId }: { recipeId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="md" icon={ChefHat} onClick={() => setOpen(true)}>
        I cooked this
      </Button>
      <CookLogDialog
        open={open}
        onClose={() => setOpen(false)}
        title="I cooked this"
        submitLabel="Add to the log"
        successMessage="Added to the cook log"
        onSave={(input) => addCookLogAction(recipeId, input)}
      />
    </>
  );
}
