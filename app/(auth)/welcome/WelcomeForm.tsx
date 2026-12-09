'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { DISPLAY_NAME_MAX } from '@/lib/displayName';
import { saveDisplayName, type WelcomeState } from './actions';

export function WelcomeForm({ next, defaultName }: { next: string; defaultName: string }) {
  const [state, formAction, pending] = useActionState<WelcomeState, FormData>(saveDisplayName, {
    error: null,
  });

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field
        label="Your name"
        help="Family members see this instead of your email."
        error={state.error}
      >
        <Input
          name="name"
          defaultValue={defaultName}
          autoComplete="name"
          maxLength={DISPLAY_NAME_MAX}
          placeholder="e.g. Grandma Olga"
          required
          autoFocus
        />
      </Field>
      <Button type="submit" pending={pending} className="w-full">
        {pending ? 'Saving…' : 'Continue'}
      </Button>
    </form>
  );
}
