'use client';

import { Plus } from 'lucide-react';
import { useActionState, useState } from 'react';
import { createCookbookAction, type FormState } from '@/app/(app)/cookbooks/actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { COOKBOOK_NAME_MAX } from '@/lib/cookbookName';

export function NewCookbookButton({
  variant = 'secondary',
}: {
  variant?: 'primary' | 'secondary';
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(createCookbookAction, {
    error: null,
  });

  return (
    <>
      <Button variant={variant} size="md" icon={Plus} onClick={() => setOpen(true)}>
        New cookbook
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="New cookbook"
        busy={pending}
        size="sm"
      >
        <form action={formAction} className="space-y-5 pb-3">
          <Field
            label="Name"
            help="For example “Family favourites” or “Baking”."
            error={state.error}
          >
            <Input name="name" maxLength={COOKBOOK_NAME_MAX} required autoFocus />
          </Field>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="md" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="md" pending={pending}>
              {pending ? 'Creating…' : 'Create cookbook'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
