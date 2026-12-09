'use client';

import { useActionState } from 'react';
import { DISPLAY_NAME_MAX } from '@/lib/displayName';
import { saveDisplayName, type WelcomeState } from './actions';

export function WelcomeForm({ next, defaultName }: { next: string; defaultName: string }) {
  const [state, formAction, pending] = useActionState<WelcomeState, FormData>(saveDisplayName, {
    error: null,
  });

  return (
    <form action={formAction} noValidate>
      <input type="hidden" name="next" value={next} />
      <label htmlFor="name" className="block font-medium">
        Your name
      </label>
      <p id="name-help" className="mt-1 text-sm">
        Family members see this instead of your email.
      </p>
      <input
        id="name"
        name="name"
        defaultValue={defaultName}
        autoComplete="name"
        maxLength={DISPLAY_NAME_MAX}
        required
        autoFocus
        aria-invalid={state.error ? true : undefined}
        aria-describedby={state.error ? 'name-help name-error' : 'name-help'}
        className="mt-1.5 block w-full rounded-md border px-3 py-2 text-base"
      />
      {state.error && (
        <p id="name-error" role="alert" className="mt-1.5 text-sm">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="mt-4 w-full rounded-md border px-4 py-2 font-medium"
      >
        {pending ? 'Saving…' : 'Continue'}
      </button>
    </form>
  );
}
