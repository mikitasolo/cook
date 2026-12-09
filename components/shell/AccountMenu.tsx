'use client';

import { LogOut } from 'lucide-react';
import { useTransition } from 'react';
import { signOutAction } from '@/app/actions';
import { Menu } from '@/components/ui/Menu';
import { initials } from '@/lib/initials';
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
  const [, startTransition] = useTransition();

  return (
    <Menu
      label="Account"
      triggerClassName="inline-flex size-10 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent hover:ring-2 hover:ring-accent/25"
      trigger={<Avatar initials={initials(name)} />}
      header={
        <>
          <p className="text-xs text-muted">Signed in as</p>
          <p className="truncate font-medium">{name}</p>
        </>
      }
      entries={[
        { kind: 'separator' },
        { kind: 'label', label: 'Theme' },
        {
          kind: 'radio',
          label: 'System',
          checked: choice === 'system',
          onSelect: () => setChoice('system'),
        },
        {
          kind: 'radio',
          label: 'Light',
          checked: choice === 'light',
          onSelect: () => setChoice('light'),
        },
        {
          kind: 'radio',
          label: 'Dark',
          checked: choice === 'dark',
          onSelect: () => setChoice('dark'),
        },
        { kind: 'separator' },
        {
          kind: 'item',
          label: 'Sign out',
          icon: LogOut,
          onSelect: () => startTransition(() => signOutAction()),
        },
      ]}
    />
  );
}
