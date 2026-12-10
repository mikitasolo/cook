'use client';

import { LogOut, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { setLocaleAction, signOutAction } from '@/app/actions';
import { Menu } from '@/components/ui/Menu';
import { useLocale, useT } from '@/lib/i18n/client';
import { LOCALES, LOCALE_NAMES } from '@/lib/i18n/config';
import { initials } from '@/lib/initials';
import { clearOfflineData, resumeOffline } from '@/lib/offline/client';
import { useTheme } from './useTheme';

/**
 * The initials, drawn by CSS rather than as text: the button's accessible name
 * is "Account", and visible text that isn't part of it would fail WCAG's
 * "label in name" (axe: label-content-name-mismatch).
 */
function Avatar({ initials: letters }: { initials: string }) {
  return (
    <span
      aria-hidden
      data-initials={letters}
      className="after:text-sm after:font-semibold after:content-[attr(data-initials)]"
    />
  );
}

export function AccountMenu({ name }: { name: string }) {
  const { choice, setChoice } = useTheme();
  const t = useT();
  const locale = useLocale();
  const [, startTransition] = useTransition();
  const router = useRouter();

  return (
    <Menu
      label={t('shell.account')}
      triggerClassName="inline-flex size-10 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent hover:ring-2 hover:ring-accent/25"
      trigger={<Avatar initials={initials(name)} />}
      header={
        <>
          <p className="text-xs text-muted">{t('shell.signedInAs')}</p>
          <p className="truncate font-medium">{name}</p>
        </>
      }
      entries={[
        { kind: 'separator' },
        { kind: 'label', label: t('shell.theme') },
        {
          kind: 'radio',
          label: t('shell.theme.system'),
          checked: choice === 'system',
          onSelect: () => setChoice('system'),
        },
        {
          kind: 'radio',
          label: t('shell.theme.light'),
          checked: choice === 'light',
          onSelect: () => setChoice('light'),
        },
        {
          kind: 'radio',
          label: t('shell.theme.dark'),
          checked: choice === 'dark',
          onSelect: () => setChoice('dark'),
        },
        { kind: 'separator' },
        { kind: 'label', label: t('shell.language') },
        ...LOCALES.map((code) => ({
          kind: 'radio' as const,
          label: LOCALE_NAMES[code],
          checked: locale === code,
          onSelect: () => startTransition(() => setLocaleAction(code)),
        })),
        { kind: 'separator' },
        {
          kind: 'item',
          label: t('shell.yourAccount'),
          icon: UserRound,
          onSelect: () => router.push('/account'),
        },
        {
          kind: 'item',
          label: t('shell.signOut'),
          icon: LogOut,
          // Recipes kept for offline go before the session does (COOK-23);
          // /sign-in wipes again, for a save still in flight.
          onSelect: () =>
            startTransition(async () => {
              await clearOfflineData();
              try {
                await signOutAction();
              } catch (error) {
                // Still signed in (offline, say): keep saving what they open.
                void resumeOffline();
                throw error;
              }
            }),
        },
      ]}
    />
  );
}
