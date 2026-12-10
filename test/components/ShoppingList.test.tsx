// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IngredientLine } from '@/lib/recipes/types';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const { AddToShoppingList } = await import('@/components/recipes/AddToShoppingList');
const { ShoppingList } = await import('@/components/shopping/ShoppingList');
const { ToastProvider } = await import('@/components/ui/Toast');
const { shoppingListKey } = await import('@/lib/shoppingList');
const KEY = shoppingListKey('u1');

const lines: IngredientLine[] = [
  { id: 'a', kind: 'item', quantity: '1', unit: 'cup', name: 'flour', note: null },
  { id: 'b', kind: 'item', quantity: '2', unit: null, name: 'eggs', note: null },
];

// jsdom has <dialog> but not showModal/close.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

beforeEach(() => {
  localStorage.clear();
  push.mockReset();
});

function renderBoth(factor = 1) {
  return render(
    <ToastProvider>
      <AddToShoppingList userId="u1" recipeTitle="Pancakes" lines={lines} factor={factor} />
      <ShoppingList userId="u1" />
    </ToastProvider>
  );
}

describe('shopping list', () => {
  it('starts empty with a way to find a recipe', () => {
    render(<ShoppingList userId="u1" />);
    expect(screen.getByText('Nothing on your list yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find a recipe' })).toHaveAttribute('href', '/');
  });

  it('adds a recipe at the chosen servings and shows where it came from', async () => {
    renderBoth(2);
    await userEvent.click(screen.getByRole('button', { name: 'Add to shopping list' }));
    expect(screen.getByText('Added 2 ingredients to your shopping list')).toBeInTheDocument();
    expect(screen.getByText(/2 cup/)).toBeInTheDocument();
    expect(screen.getAllByText('Pancakes')).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'View list' }));
    expect(push).toHaveBeenCalledWith('/shopping-list');
  });

  it('merges a second add of the same recipe', async () => {
    renderBoth();
    const add = screen.getByRole('button', { name: 'Add to shopping list' });
    await userEvent.click(add);
    await userEvent.click(add);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(2);
    expect(screen.getByText(/2 cup/)).toBeInTheDocument();
  });

  it('ticks off, clears ticked, and clears all after confirming', async () => {
    renderBoth();
    await userEvent.click(screen.getByRole('button', { name: 'Add to shopping list' }));
    expect(screen.getByRole('button', { name: 'Clear ticked' })).toBeDisabled();

    await userEvent.click(screen.getByRole('checkbox', { name: /flour/ }));
    expect(screen.getByRole('heading', { name: 'In the basket' })).toBeInTheDocument();
    expect(screen.getByText('1 thing to buy')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear ticked' }));
    expect(screen.queryByRole('checkbox', { name: /flour/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /eggs/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    const dialog = screen.getByRole('dialog', { name: 'Clear the whole list?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('checkbox', { name: /eggs/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Clear the whole list?' })).getByRole('button', {
        name: 'Clear all',
      })
    );
    expect(screen.getByText('Nothing on your list yet')).toBeInTheDocument();
  });

  it('removes one line', async () => {
    renderBoth();
    await userEvent.click(screen.getByRole('button', { name: 'Add to shopping list' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove eggs' }));
    expect(screen.queryByRole('checkbox', { name: /eggs/ })).toBeNull();
  });

  it('keeps each persons list apart on a shared browser', () => {
    localStorage.setItem(
      shoppingListKey('someone-else'),
      JSON.stringify([
        {
          id: 'x',
          name: 'secret',
          quantity: null,
          unit: null,
          note: null,
          checked: false,
          from: [],
        },
      ])
    );
    render(<ShoppingList userId="u1" />);
    expect(screen.queryByText('secret')).toBeNull();
    expect(screen.getByText('Nothing on your list yet')).toBeInTheDocument();
  });

  it('survives a corrupt saved list', () => {
    localStorage.setItem(KEY, '{oops');
    render(<ShoppingList userId="u1" />);
    expect(screen.getByText('Nothing on your list yet')).toBeInTheDocument();
  });
});
