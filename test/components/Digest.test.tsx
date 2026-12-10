// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const setDigestAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/account/actions', () => ({ setDigestAction }));
const unsubscribeAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/(auth)/unsubscribe/actions', () => ({ unsubscribeAction }));

const { DigestSetting } = await import('@/components/account/DigestSetting');
const { default: Unsubscribe } = await import('@/app/(auth)/unsubscribe/Unsubscribe');

const TOKEN = `${'a'.repeat(48)}.${'b'.repeat(43)}`;

beforeEach(() => {
  setDigestAction.mockReset().mockResolvedValue({ ok: true });
  unsubscribeAction.mockReset().mockResolvedValue({ status: 'done' });
  window.history.replaceState(null, '', '/');
});

describe('DigestSetting', () => {
  it('turns the email on when it is off, and off when it is on', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DigestSetting on={false} />);
    expect(screen.getByText('Off.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Turn on weekly email' }));
    expect(setDigestAction).toHaveBeenCalledWith(true);

    rerender(<DigestSetting on />);
    await user.click(screen.getByRole('button', { name: 'Turn off weekly email' }));
    expect(setDigestAction).toHaveBeenLastCalledWith(false);
  });

  it('says so when saving fails', async () => {
    setDigestAction.mockRejectedValue(new Error('offline'));
    render(<DigestSetting on={false} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Turn on weekly email' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn’t save/);
  });
});

describe('Unsubscribe', () => {
  it('reads the token from the fragment, clears it from the address bar, and waits for a click', async () => {
    window.history.replaceState(null, '', `/unsubscribe#${TOKEN}`);
    render(<Unsubscribe />);
    expect(window.location.hash).toBe('');
    expect(unsubscribeAction).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Turn it off' }));
    expect(unsubscribeAction).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(await screen.findByRole('heading', { name: 'The weekly email is off' })).toBeTruthy();
  });

  it('answers a link without a well-formed token at once, without calling the server', () => {
    window.history.replaceState(null, '', '/unsubscribe#nope');
    render(<Unsubscribe />);
    expect(screen.getByRole('heading', { name: 'This link doesn’t work' })).toBeTruthy();
    expect(unsubscribeAction).not.toHaveBeenCalled();
  });

  it('shows the same dead-link answer when the server refuses the token', async () => {
    unsubscribeAction.mockResolvedValue({ status: 'invalid' });
    window.history.replaceState(null, '', `/unsubscribe#${TOKEN}`);
    render(<Unsubscribe />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Turn it off' }));
    expect(await screen.findByRole('heading', { name: 'This link doesn’t work' })).toBeTruthy();
  });
});
