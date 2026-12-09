'use client';

import { useActionState } from 'react';
import { requestSignInLink, type SignInState } from './actions';

export function SignInForm({ next, linkExpired }: { next: string; linkExpired: boolean }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(requestSignInLink, {
    status: 'idle',
  });

  if (state.status === 'sent') {
    return (
      <div role="status">
        <h2 className="text-xl font-semibold">Check your email</h2>
        <p className="mt-2">
          We sent a sign-in link to <strong>{state.email}</strong>. It works once, for 24 hours.
        </p>
        <p className="mt-4 text-sm">
          Not there? Check spam, or{' '}
          <a href={`/sign-in?next=${encodeURIComponent(next)}`} className="underline">
            use a different address
          </a>
          .
        </p>
      </div>
    );
  }

  const error = state.status === 'invalid' || state.status === 'failed' ? state.message : null;

  return (
    <form action={formAction} noValidate>
      {linkExpired && !error && (
        <p role="alert" className="mb-4">
          That link has expired or was already used. Enter your email for a new one.
        </p>
      )}
      <input type="hidden" name="next" value={next} />
      <label htmlFor="email" className="block font-medium">
        Email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        autoFocus
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'email-error' : undefined}
        className="mt-1.5 block w-full rounded-md border px-3 py-2 text-base"
      />
      {error && (
        <p id="email-error" role="alert" className="mt-1.5 text-sm">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="mt-4 w-full rounded-md border px-4 py-2 font-medium"
      >
        {pending ? 'Sending link…' : 'Email me a sign-in link'}
      </button>
    </form>
  );
}
