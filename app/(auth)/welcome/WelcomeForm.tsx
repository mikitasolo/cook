'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { useT } from '@/lib/i18n/client';
import { DISPLAY_NAME_MAX } from '@/lib/displayName';
import { saveDisplayName, type WelcomeState } from './actions';

export function WelcomeForm({ next, defaultName }: { next: string; defaultName: string }) {
  const t = useT();
  const [state, formAction, pending] = useActionState<WelcomeState, FormData>(saveDisplayName, {
    error: null,
  });

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label={t('welcome.name')} help={t('welcome.nameHelp')} error={state.error}>
        <Input
          name="name"
          defaultValue={defaultName}
          autoComplete="name"
          maxLength={DISPLAY_NAME_MAX}
          placeholder={t('welcome.namePlaceholder')}
          required
          autoFocus
        />
      </Field>
      <Button type="submit" pending={pending} className="w-full">
        {pending ? t('welcome.saving') : t('welcome.continue')}
      </Button>
    </form>
  );
}
