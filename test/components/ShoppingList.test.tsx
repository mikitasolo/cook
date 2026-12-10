// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IngredientLine } from '@/lib/recipes/types';
import type { ShoppingItem } from '@/lib/shoppingList';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

vi.mock('@/app/(app)/shopping-list/actions', async () =>
  (await import('./fakeShoppingServer')).fakeShoppingActions()
);

const {
  fakeActions: actions,
  resetShoppingServer,
  shoppingServer: server,
} = await import('./fakeShoppingServer');
const { AddToShoppingList } = await import('@/components/recipes/AddToShoppingList');
const { ShoppingList } = await import('@/components/shopping/ShoppingList');
const { ToastProvider } = await import('@/components/ui/Toast');
const { shoppingListKey } = await import('@/lib/shoppingList');
const { resetShoppingListStores } = await import('@/lib/useShoppingList');
const KEY = shoppingListKey('u1');

const lines: IngredientLine[] = [
  { id: 'a', kind: 'item', quantity: '1', unit: 'cup', name: 'flour', note: null },
  { id: 'b', kind: 'item', quantity: '2', unit: null, name: 'eggs', note: null },
];

function line(id: string, name: string, extra: Partial<ShoppingItem> = {}): ShoppingItem {
  return { id, name, quantity: null, unit: null, note: null, checked: false, from: [], ...extra };
}

// jsdom has <dialog> but not showModal/close.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

beforeEach(async () => {
  localStorage.clear();
  push.mockReset();
  await resetShoppingServer();
});

function renderBoth(factor = 1) {
  return render(
    <ToastProvider>
      <AddToShoppingList userId="u1" recipeTitle="Pancakes" lines={lines} factor={factor} />
      <ShoppingList userId="u1" />
    </ToastProvider>
  );
}

const addButton = () => screen.getByRole('button', { name: 'Add to shopping list' });

describe('shopping list', () => {
  it('starts empty with a way to find a recipe', async () => {
    render(<ShoppingList userId="u1" />);
    expect(await screen.findByText('Nothing on your list yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find a recipe' })).toHaveAttribute('href', '/');
  });

  it('shows the list saved to the account', async () => {
    Object.assign(server, {
      items: [line('x', 'rice', { quantity: '1', unit: 'kg' })],
      version: 4,
    });
    render(<ShoppingList userId="u1" />);
    expect(await screen.findByRole('checkbox', { name: /rice/ })).toBeInTheDocument();
    expect(screen.getByText('1 kg')).toBeInTheDocument();
  });

  it('adds a recipe at the chosen servings, saves it, and shows where it came from', async () => {
    renderBoth(2);
    await screen.findByText('Nothing on your list yet');
    await userEvent.click(addButton());
    expect(
      await screen.findByText('Added 2 ingredients to your shopping list')
    ).toBeInTheDocument();
    expect(screen.getByText(/2 cup/)).toBeInTheDocument();
    expect(screen.getAllByText('Pancakes')).toHaveLength(2);
    expect(server.items).toHaveLength(2);
    expect(server.version).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'View list' }));
    expect(push).toHaveBeenCalledWith('/shopping-list');
  });

  it('waits for the list to load before adding, so nothing saved is overwritten', async () => {
    Object.assign(server, { items: [line('x', 'rice')], version: 2 });
    render(
      <ToastProvider>
        <AddToShoppingList userId="u1" recipeTitle="Pancakes" lines={lines} factor={1} />
      </ToastProvider>
    );
    // Clicked at once, before the load has answered.
    await userEvent.click(addButton());
    expect(
      await screen.findByText('Added 2 ingredients to your shopping list')
    ).toBeInTheDocument();
    expect(server.items.map((item) => item.name)).toEqual(['rice', 'flour', 'eggs']);
  });

  it('merges a second add of the same recipe', async () => {
    renderBoth();
    await screen.findByText('Nothing on your list yet');
    await userEvent.click(addButton());
    await screen.findByText(/1 cup/);
    await userEvent.click(addButton());
    await waitFor(() => expect(server.version).toBe(2));
    expect(server.items).toHaveLength(2);
    expect(screen.getByText(/2 cup/)).toBeInTheDocument();
  });

  it('applies an edit again on top of a change another device saved first', async () => {
    Object.assign(server, { items: [line('x', 'rice')], version: 1 });
    render(<ShoppingList userId="u1" />);
    await screen.findByRole('checkbox', { name: /rice/ });
    // Meanwhile, the phone added milk.
    Object.assign(server, { items: [line('x', 'rice'), line('y', 'milk')], version: 2 });

    await userEvent.click(screen.getByRole('checkbox', { name: /rice/ }));

    await screen.findByRole('checkbox', { name: /milk/ });
    expect(server.version).toBe(3);
    expect(server.items).toEqual([line('x', 'rice', { checked: true }), line('y', 'milk')]);
    expect(screen.getByRole('checkbox', { name: /rice/ })).toBeChecked();
  });

  it('puts the list back and says so when a save fails', async () => {
    Object.assign(server, { items: [line('x', 'rice')], version: 1 });
    render(<ShoppingList userId="u1" />);
    await screen.findByRole('checkbox', { name: /rice/ });
    server.fail = true;

    await userEvent.click(screen.getByRole('button', { name: 'Remove rice' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t save your last change, so the list is back as it was.'
    );
    expect(screen.getByRole('checkbox', { name: /rice/ })).toBeInTheDocument();
    expect(server.items).toEqual([line('x', 'rice')]);
  });

  it('shows what was saved when a save’s answer is lost after it landed', async () => {
    Object.assign(server, { items: [line('x', 'rice')], version: 1 });
    render(<ShoppingList userId="u1" />);
    await screen.findByRole('checkbox', { name: /rice/ });
    actions.saveShoppingListAction.mockImplementationOnce(async (items: ShoppingItem[]) => {
      Object.assign(server, { items, version: server.version + 1 });
      throw new Error('connection reset');
    });

    await userEvent.click(screen.getByRole('button', { name: 'Remove rice' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    // Loaded again: the removal did land, so the screen agrees with the server.
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /rice/ })).toBeNull());
  });

  it('loads the list again when another tab saved it', async () => {
    render(<ShoppingList userId="u1" />);
    await screen.findByText('Nothing on your list yet');
    Object.assign(server, { items: [line('y', 'milk')], version: 1 });
    const otherTab = new BroadcastChannel('cook:shopping-list');
    otherTab.postMessage('u1');
    otherTab.close();
    expect(await screen.findByRole('checkbox', { name: /milk/ })).toBeInTheDocument();
  });

  it('fails the load, without leaving the page, once signed out', async () => {
    actions.getShoppingListAction.mockResolvedValueOnce({ error: 'signed-out' } as never);
    render(<ShoppingList userId="u1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load your shopping list.');
  });

  // regression: on a recipe read offline, the list's load was posted anyway and
  // failed with a console error on every page.
  it('asks nothing while offline, and loads once back online', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    Object.assign(server, { items: [line('x', 'rice')], version: 1 });
    render(<ShoppingList userId="u1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load your shopping list.');
    expect(actions.getShoppingListAction).not.toHaveBeenCalled();

    onLine.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByRole('checkbox', { name: /rice/ })).toBeInTheDocument();
    onLine.mockRestore();
  });

  it('says when adding couldn’t be saved', async () => {
    server.fail = true;
    render(
      <ToastProvider>
        <AddToShoppingList userId="u1" recipeTitle="Pancakes" lines={lines} factor={1} />
      </ToastProvider>
    );
    await userEvent.click(addButton());
    expect(
      await screen.findByText(
        'Couldn’t save to your shopping list. Check your connection and try again.'
      )
    ).toBeInTheDocument();
  });

  it('offers to try again when the list can’t load', async () => {
    server.fail = true;
    render(<ShoppingList userId="u1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load your shopping list.');
    server.fail = false;
    server.items = [line('x', 'rice')];
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('checkbox', { name: /rice/ })).toBeInTheDocument();
  });

  it('ticks off, clears ticked, and clears all after confirming', async () => {
    renderBoth();
    await screen.findByText('Nothing on your list yet');
    await userEvent.click(addButton());
    await screen.findByRole('checkbox', { name: /flour/ });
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
    await waitFor(() => expect(server.items).toEqual([]));
  });

  it('removes one line', async () => {
    renderBoth();
    await screen.findByText('Nothing on your list yet');
    await userEvent.click(addButton());
    await userEvent.click(await screen.findByRole('button', { name: 'Remove eggs' }));
    expect(screen.queryByRole('checkbox', { name: /eggs/ })).toBeNull();
    await waitFor(() => expect(server.items.map((item) => item.name)).toEqual(['flour']));
  });

  it('loads the list again when the tab comes back into view', async () => {
    render(<ShoppingList userId="u1" />);
    await screen.findByText('Nothing on your list yet');
    server.items = [line('y', 'milk')];
    server.version = 1;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByRole('checkbox', { name: /milk/ })).toBeInTheDocument();
  });
});

describe('a list kept in this browser before syncing', () => {
  const local = [line('old-1', 'butter'), line('old-2', 'salt')];

  it('is merged into the saved list once, then removed from the browser', async () => {
    Object.assign(server, { items: [line('x', 'rice')], version: 1 });
    localStorage.setItem(KEY, JSON.stringify(local));

    render(<ShoppingList userId="u1" />);

    expect(await screen.findByRole('checkbox', { name: /butter/ })).toBeInTheDocument();
    expect(server.items.map((item) => item.name)).toEqual(['rice', 'butter', 'salt']);
    expect(localStorage.getItem(KEY)).toBeNull();

    // A later load doesn't bring it in again.
    resetShoppingListStores();
    render(<ShoppingList userId="u1" />);
    await waitFor(() => expect(actions.getShoppingListAction).toHaveBeenCalled());
    expect(server.imported).toHaveLength(1);
  });

  it('stays in the browser when the merge fails, to be tried next time', async () => {
    server.fail = true;
    localStorage.setItem(KEY, JSON.stringify(local));
    render(<ShoppingList userId="u1" />);
    await screen.findByRole('alert');
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  it('never brings in another person’s list from a shared browser', async () => {
    localStorage.setItem(shoppingListKey('someone-else'), JSON.stringify([line('s', 'secret')]));
    render(<ShoppingList userId="u1" />);
    expect(await screen.findByText('Nothing on your list yet')).toBeInTheDocument();
    expect(screen.queryByText('secret')).toBeNull();
    expect(server.imported).toEqual([]);
    expect(localStorage.getItem(shoppingListKey('someone-else'))).not.toBeNull();
  });

  it('ignores a corrupt one', async () => {
    localStorage.setItem(KEY, '{oops');
    render(<ShoppingList userId="u1" />);
    expect(await screen.findByText('Nothing on your list yet')).toBeInTheDocument();
    expect(server.imported).toEqual([]);
  });
});
