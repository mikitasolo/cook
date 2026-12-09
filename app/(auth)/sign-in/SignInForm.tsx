'use client';

import { MailCheck } from 'lucide-react';
import { useActionState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { requestSignInLink, type SignInState } from './actions';

export function SignInForm({ next, linkExpired }: { next: string; linkExpired: boolean }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(requestSignInLink, {
    status: 'idle',
  });

  if (state.status === 'sent') {
    return (
      <div role="status">
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
          <Icon icon={MailCheck} size="lg" />
        </span>
        <h1 className="text-2xl">Check your email</h1>
        <p className="mt-2 text-muted">
          We sent a sign-in link to <span className="font-medium text-ink">{state.email}</span>. It
          works once, for the next 24 hours.
        </p>
        <p className="mt-6 text-sm text-muted">
          Nothing there? Check spam, or{' '}
          <a
            href={`/sign-in?next=${encodeURIComponent(next)}`}
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            use another address
          </a>
          .
        </p>
      </div>
    );
  }

  const error = state.status === 'invalid' || state.status === 'failed' ? state.message : null;

  return (
    <>
      <h1 className="text-2xl">Sign in</h1>
      <p className="mt-1.5 mb-6 text-muted">No password needed: we’ll email you a link.</p>
      {linkExpired && !error && (
        <p className="mb-5 rounded-md bg-accent-soft px-3.5 py-2.5 text-sm text-accent">
          That link has expired or was already used. Enter your email for a new one.
        </p>
      )}
      <form action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" error={error}>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            required
            autoFocus
          />
        </Field>
        <Button type="submit" pending={pending} className="w-full">
          {pending ? 'Sending link…' : 'Email me a sign-in link'}
        </Button>
      </form>
    </>
  );
}
