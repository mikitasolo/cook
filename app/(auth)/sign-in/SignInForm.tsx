'use client';

import { MailCheck } from 'lucide-react';
import { useActionState, useRef, useState } from 'react';
import { TurnstileWidget, type TurnstileHandle } from '@/components/TurnstileWidget';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { requestSignInLink, type SignInState } from './actions';

/** How long a submit waits for a Turnstile token still on its way. */
export const TOKEN_WAIT_MS = 5_000;

export function SignInForm({
  next,
  linkExpired,
  turnstileSiteKey,
}: {
  next: string;
  linkExpired: boolean;
  /** Turnstile's site key, or null while the bot check is off. */
  turnstileSiteKey: string | null;
}) {
  const turnstile = useRef<TurnstileHandle>(null);
  /** The widget reported it can't run (its script didn't load). */
  const checkBlocked = useRef(false);
  // Remounting the widget loads Cloudflare's script again (after a blocker is turned off).
  const [widgetKey, setWidgetKey] = useState(0);
  const [state, formAction, pending] = useActionState<SignInState, FormData>(
    async (previous, formData) => {
      let token: string | null = null;
      if (turnstileSiteKey) {
        token = (await turnstile.current?.getToken(TOKEN_WAIT_MS)) ?? null;
        if (token) formData.set('cf-turnstile-response', token);
      }
      const result = await requestSignInLink(previous, formData);
      if (result.status !== 'failed') return result;
      if (token) {
        // A checked token is spent: fetch a fresh one for the next try. (An
        // invalid address is refused before the check, so its token still works.)
        turnstile.current?.reset();
      } else if (result.challenge) {
        // Nothing was sent: either the check never loaded, or it's waiting for a click.
        if (checkBlocked.current) {
          checkBlocked.current = false;
          setWidgetKey((key) => key + 1);
          return {
            ...result,
            message:
              'The “not a bot” check couldn’t load. Allow challenges.cloudflare.com in your content blocker, or try another browser.',
          };
        }
        return { ...result, message: 'Finish the “not a bot” check above, then try again.' };
      }
      return result;
    },
    { status: 'idle' }
  );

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
        {turnstileSiteKey && (
          <TurnstileWidget
            key={widgetKey}
            ref={turnstile}
            siteKey={turnstileSiteKey}
            // Checked by the sign-in action (SIGN_IN_ACTION): keep the two the same.
            action="sign-in"
            onLoadError={() => {
              checkBlocked.current = true;
            }}
          />
        )}
        <Button type="submit" pending={pending} className="w-full">
          {pending ? 'Sending link…' : 'Email me a sign-in link'}
        </Button>
      </form>
    </>
  );
}
