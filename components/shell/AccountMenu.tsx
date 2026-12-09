'use client';

import { LogOut } from 'lucide-react';
import { useTransition } from 'react';
import { signOutAction } from '@/app/actions';
import { Menu } from '@/components/ui/Menu';
import { initials } from '@/lib/initials';
import { useTheme } from './useTheme';

export function AccountMenu({ name }: { name: string }) {
  const { choice, setChoice } = useTheme();
  const [, startTransition] = useTransition();

  return (
    <Menu
      label="Account"
      triggerClassName="inline-flex size-10 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent hover:ring-2 hover:ring-accent/25"
      trigger={<span aria-hidden>{initials(name)}</span>}
      header={
        <>
          <p className="text-muted text-xs">Signed in as</p>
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
