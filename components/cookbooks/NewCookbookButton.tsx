'use client';

import { Plus } from 'lucide-react';
import { useActionState, useState } from 'react';
import { createCookbookAction, type FormState } from '@/app/(app)/cookbooks/actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { useT } from '@/lib/i18n/client';
import { COOKBOOK_NAME_MAX } from '@/lib/cookbookName';

export function NewCookbookButton({
  variant = 'secondary',
}: {
  variant?: 'primary' | 'secondary';
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(createCookbookAction, {
    error: null,
  });

  return (
    <>
      <Button variant={variant} size="md" icon={Plus} onClick={() => setOpen(true)}>
        {t('cookbook.new')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('cookbook.new')}
        busy={pending}
        size="sm"
      >
        <form action={formAction} className="space-y-5 pb-3">
          <Field label={t('cookbook.name')} help={t('cookbook.nameHelp')} error={state.error}>
            <Input name="name" maxLength={COOKBOOK_NAME_MAX} required autoFocus />
          </Field>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="md" onClick={() => setOpen(false)} disabled={pending}>
              {t('cookbook.cancel')}
            </Button>
            <Button type="submit" size="md" pending={pending}>
              {pending ? t('cookbook.creating') : t('cookbook.create')}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
