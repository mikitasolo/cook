// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const signOutAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/actions', () => ({ signOutAction }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const calls = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/offline/client', () => ({
  clearOfflineData: vi.fn(async () => {
    calls.push('clearOfflineData');
  }),
  resumeOffline: vi.fn(async () => {
    calls.push('resumeOffline');
  }),
}));

const { AccountMenu } = await import('@/components/shell/AccountMenu');

let prefersDark = false;
beforeEach(() => {
  localStorage.clear();
  signOutAction.mockReset();
  prefersDark = false;
  vi.stubGlobal('matchMedia', () => ({
    matches: prefersDark,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

async function openMenu() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Account' }));
  return user;
}

describe('AccountMenu', () => {
  it('shows who is signed in, with initials on the trigger', async () => {
    render(<AccountMenu name="Olga Petrova" />);
    expect(
      screen.getByRole('button', { name: 'Account' }).querySelector('[data-initials]')
    ).toHaveAttribute('data-initials', 'OP');
    await openMenu();
    expect(screen.getByText('Olga Petrova')).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('switches to Dark, remembers it, and back to System forgets it', async () => {
    render(<AccountMenu name="Olga" />);
    let user = await openMenu();
    await user.click(screen.getByRole('menuitemradio', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('cook-theme')).toBe('dark');

    prefersDark = false;
    user = await openMenu();
    await user.click(screen.getByRole('menuitemradio', { name: 'System' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('cook-theme')).toBeNull();
  });

  it('starts from the stored choice', async () => {
    localStorage.setItem('cook-theme', 'light');
    render(<AccountMenu name="Olga" />);
    await openMenu();
    expect(screen.getByRole('menuitemradio', { name: 'Light' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('signs out, wiping the recipes kept for offline first (COOK-23)', async () => {
    calls.length = 0;
    signOutAction.mockImplementation(async () => {
      calls.push('signOutAction');
    });
    render(<AccountMenu name="Olga" />);
    const user = await openMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
    expect(calls).toEqual(['clearOfflineData', 'signOutAction']);
  });

  it('keeps saving for offline when signing out fails (still signed in)', async () => {
    calls.length = 0;
    signOutAction.mockImplementation(async () => {
      calls.push('signOutAction');
      throw new Error('offline');
    });
    // The failure reaches React's error handling, as it did before.
    const onError = (event: ErrorEvent | PromiseRejectionEvent) => event.preventDefault();
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    try {
      render(<AccountMenu name="Olga" />);
      const user = await openMenu();
      await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
      await waitFor(() =>
        expect(calls).toEqual(['clearOfflineData', 'signOutAction', 'resumeOffline'])
      );
    } finally {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onError);
    }
  });

  it('opens the account page', async () => {
    push.mockReset();
    render(<AccountMenu name="Olga" />);
    const user = await openMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Your account' }));
    expect(push).toHaveBeenCalledWith('/account');
  });
});
