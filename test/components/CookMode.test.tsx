// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import type { CookStep } from '@/lib/recipes/cookMode';
import type { IngredientLine } from '@/lib/recipes/types';

// The shopping list button loads the list through server actions.
vi.mock('@/app/(app)/shopping-list/actions', async () =>
  (await import('./fakeShoppingServer')).fakeShoppingActions()
);
vi.mock('@/app/(app)/recipes/cookLogActions', () => ({ addCookLogAction: vi.fn() }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { CookMode } = await import('@/components/cookMode/CookMode');

const steps: CookStep[] = [
  { id: 's1', number: 1, text: 'Chop the onions', section: null },
  { id: 's2', number: 2, text: 'Simmer for 20 minutes', section: 'Sauce' },
];
const ingredients: IngredientLine[] = [
  { id: 'i1', kind: 'item', quantity: '2', unit: null, name: 'onions', note: null },
];

function setup(canLog = true) {
  return render(
    <ToastProvider>
      <CookMode
        recipeId="r1"
        title="Soup"
        steps={steps}
        ingredients={ingredients}
        servings={null}
        canLog={canLog}
        exitHref="/recipes/r1"
      />
    </ToastProvider>
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe('CookMode', () => {
  it('shows one step and moves with the buttons and the arrow keys', async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.getByText('Chop the onions')).toBeTruthy();
    expect(screen.queryByText('Simmer for 20 minutes')).toBeNull();
    expect((screen.getByRole('button', { name: 'Back' }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Simmer for 20 minutes')).toBeTruthy();
    expect(screen.getByText('Sauce')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('Chop the onions')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('Simmer for 20 minutes')).toBeTruthy();
  });

  it('moves with a swipe', () => {
    setup();
    const root = screen.getByRole('navigation', { name: 'Steps' }).parentElement!;
    fireEvent.touchStart(root, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(root, { changedTouches: [{ clientX: 100, clientY: 110 }] });
    expect(screen.getByText('Simmer for 20 minutes')).toBeTruthy();
  });

  it('ends with the cook log button for anyone who can log, and not otherwise', async () => {
    const user = userEvent.setup();
    const { unmount } = setup(true);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.getByRole('heading', { name: 'All done' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'I cooked this' })).toBeTruthy();
    unmount();

    setup(false);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.queryByRole('button', { name: 'I cooked this' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to the recipe' })).toBeTruthy();
  });

  it('keeps ingredient ticks in this browser only, per recipe', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Ingredients' }));
    await user.click(screen.getByRole('checkbox'));
    expect(JSON.parse(localStorage.getItem('cook:ticks:r1')!)).toEqual(['i1']);
  });

  it('runs a timer found in the step text', () => {
    vi.useFakeTimers();
    setup();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Start 20 minutes timer' }));
    expect(screen.getByRole('timer').textContent).toBe('20:00');
    act(() => {
      vi.advanceTimersByTime(65_000);
    });
    expect(screen.getByRole('timer').textContent).toBe('18:55');
  });

  it('keeps a running timer when moving to another step and back', () => {
    // regression: the step was remounted on every move, dropping the countdown
    vi.useFakeTimers();
    setup();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Start 20 minutes timer' }));
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('timer')).toBeTruthy();
  });

  it('ignores swipes that start inside a dialog', () => {
    // regression: a drag on the rating inside the log dialog changed the step
    setup();
    const dialog = document.createElement('dialog');
    const inner = document.createElement('div');
    dialog.append(inner);
    document.body.append(dialog);
    const root = screen.getByRole('navigation', { name: 'Steps' }).parentElement!;
    root.append(dialog);
    fireEvent.touchStart(inner, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(inner, { changedTouches: [{ clientX: 100, clientY: 100 }] });
    expect(screen.getByText('Chop the onions')).toBeTruthy();
  });

  it('asks for a wake lock when supported and carries on without one', () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const { unmount } = setup();
    expect(request).toHaveBeenCalledWith('screen');
    unmount();
    Reflect.deleteProperty(navigator, 'wakeLock');
    setup();
    expect(screen.getByText('Chop the onions')).toBeTruthy();
  });
});
