'use client';

import { MailCheck } from 'lucide-react';
import { useActionState, useRef, useState } from 'react';
import { TurnstileWidget, type TurnstileHandle } from '@/components/TurnstileWidget';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { useT } from '@/lib/i18n/client';
import { requestSignInLink, type SignInState } from './actions';

/** How long a submit waits for a Turnstile token still on its way. */
export const TOKEN_WAIT_MS = 5_000;

export function SignInForm({
  next,
  linkExpired,
  accountDeleted = false,
  turnstileSiteKey,
}: {
  next: string;
  linkExpired: boolean;
  /** Just deleted their account (COOK-22): say it's done. */
  accountDeleted?: boolean;
  /** Turnstile's site key, or null while the bot check is off. */
  turnstileSiteKey: string | null;
}) {
  const t = useT();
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
            message: t('signIn.botBlocked'),
          };
        }
        return { ...result, message: t('signIn.botPending') };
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
        <h1 className="text-2xl">{t('signIn.checkTitle')}</h1>
        <p className="mt-2 text-muted">
          {t('signIn.sentBefore')}
          <span className="font-medium text-ink">{state.email}</span>
          {t('signIn.sentAfter')}
        </p>
        <p className="mt-6 text-sm text-muted">
          {t('signIn.nothingThere')}
          <a
            href={`/sign-in?next=${encodeURIComponent(next)}`}
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            {t('signIn.anotherAddress')}
          </a>
          .
        </p>
      </div>
    );
  }

  const error = state.status === 'invalid' || state.status === 'failed' ? state.message : null;

  return (
    <>
      <h1 className="text-2xl">{t('signIn.title')}</h1>
      <p className="mt-1.5 mb-6 text-muted">{t('signIn.lead')}</p>
      {accountDeleted && !linkExpired && !error && (
        <p
          role="status"
          className="mb-5 rounded-md bg-accent-soft px-3.5 py-2.5 text-sm text-accent"
        >
          {t('signIn.accountDeleted')}
        </p>
      )}
      {linkExpired && !error && (
        <p className="mb-5 rounded-md bg-accent-soft px-3.5 py-2.5 text-sm text-accent">
          {t('signIn.expired')}
        </p>
      )}
      <form action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label={t('signIn.email')} error={error}>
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
          {pending ? t('signIn.sending') : t('signIn.submit')}
        </Button>
      </form>
    </>
  );
}
