// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, todayIn } from '@/lib/calendarDate';
import type { PlanEntry } from '@/lib/mealPlan/types';
import { weekDays, weekStart } from '@/lib/mealPlan/week';

const actions = vi.hoisted(() => ({
  addToPlanAction: vi.fn(),
  removeFromPlanAction: vi.fn(),
  cookFromPlanAction: vi.fn(),
}));
vi.mock('@/app/(app)/plan/actions', () => actions);
// The shopping list loads and saves through server actions.
vi.mock('@/app/(app)/shopping-list/actions', async () =>
  (await import('./fakeShoppingServer')).fakeShoppingActions()
);
const { resetShoppingServer, settle, shoppingServer } = await import('./fakeShoppingServer');
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { ToastProvider } = await import('@/components/ui/Toast');
const { MealPlanWeek } = await import('@/components/mealPlan/MealPlanWeek');
const { AddToPlan } = await import('@/components/mealPlan/AddToPlan');

const today = todayIn();
const days = weekDays(weekStart(today));

function entry(over: Partial<PlanEntry>): PlanEntry {
  return {
    id: 'e1',
    day: today,
    cooked: false,
    recipeId: 'r1',
    title: 'Borscht',
    cookbookId: 'c1',
    cookbookName: 'Family',
    ingredients: [{ id: 'i', kind: 'item', name: 'beets', quantity: '2', unit: null, note: null }],
    shared: false,
    mine: true,
    plannedBy: null,
    canRemove: true,
    ...over,
  };
}

function renderWeek(entries: PlanEntry[]) {
  render(
    <ToastProvider>
      <MealPlanWeek userId="u1" days={days} entries={entries} />
    </ToastProvider>
  );
  return userEvent.setup();
}

beforeAll(() => {
  // jsdom has <dialog> but not showModal/close.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

beforeEach(async () => {
  await resetShoppingServer();
  Object.values(actions).forEach((fn) => fn.mockReset());
  router.push.mockReset();
  router.refresh.mockReset();
  router.replace.mockReset();
  localStorage.clear();
});

describe('MealPlanWeek', () => {
  it('shows seven days, today marked, with "Nothing planned" on empty days', () => {
    renderWeek([]);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(7);
    expect(screen.getAllByText('Nothing planned')).toHaveLength(7);
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Add this week’s ingredients/ })
    ).not.toBeInTheDocument();
  });

  it('offers "Cooked it" only on or after the day, and not once cooked', () => {
    const future = addDays(today, 1);
    renderWeek([
      entry({ id: 'past', title: 'Soup', day: today }),
      entry({ id: 'cooked', title: 'Pie', day: today, cooked: true }),
      ...(days.includes(future) ? [entry({ id: 'future', title: 'Stew', day: future })] : []),
    ]);
    expect(screen.getByRole('button', { name: /^Cooked it: Soup/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Cooked it: Pie/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Cooked it: Stew/ })).not.toBeInTheDocument();
    expect(screen.getByText('Cooked')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Soup' })).toHaveAttribute('href', '/recipes/r1');
  });

  it('logs a planned day in one tap and refreshes', async () => {
    actions.cookFromPlanAction.mockResolvedValue({ ok: true });
    const user = renderWeek([entry({})]);
    await user.click(screen.getByRole('button', { name: /^Cooked it: Borscht/ }));
    expect(actions.cookFromPlanAction).toHaveBeenCalledWith('e1');
    expect(await screen.findByText('Added to the cook log')).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says so when the entry was already logged', async () => {
    actions.cookFromPlanAction.mockResolvedValue({ ok: true, already: true });
    const user = renderWeek([entry({})]);
    await user.click(screen.getByRole('button', { name: /^Cooked it: Borscht/ }));
    expect(await screen.findByText('Already in the cook log')).toBeInTheDocument();
  });

  it('leaves cooked recipes off the shopping list', async () => {
    const user = renderWeek([
      entry({}),
      entry({
        id: 'e2',
        cooked: true,
        ingredients: [
          { id: 'j', kind: 'item', name: 'flour', quantity: '1', unit: null, note: null },
        ],
      }),
    ]);
    await settle();
    await user.click(screen.getByRole('button', { name: /Add this week’s ingredients/ }));
    await settle();
    const list = shoppingServer.items;
    expect(list.map((i) => i.name)).toEqual(['beets']);
  });

  // regression: the week's button used the fire-and-forget edit, so a click
  // before the list loaded said it couldn't save, and a failed save said "Added".
  it('waits for the list to load, then says it was added', async () => {
    shoppingServer.items = [
      { id: 'x', name: 'rice', quantity: null, unit: null, note: null, checked: false, from: [] },
    ];
    shoppingServer.version = 3;
    const user = renderWeek([entry({})]);
    await user.click(screen.getByRole('button', { name: /Add this week’s ingredients/ }));
    expect(await screen.findByText(/Added 1 ingredient/)).toBeInTheDocument();
    expect(shoppingServer.items.map((i) => i.name)).toEqual(['rice', 'beets']);
  });

  it('says so when the week couldn’t be added', async () => {
    shoppingServer.fail = true;
    const user = renderWeek([entry({})]);
    await user.click(screen.getByRole('button', { name: /Add this week’s ingredients/ }));
    expect(
      await screen.findByText(
        'Couldn’t save to your shopping list. Check your connection and try again.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Added 1 ingredient/)).not.toBeInTheDocument();
  });

  it('offers no shopping when everything is cooked', () => {
    renderWeek([entry({ cooked: true })]);
    expect(
      screen.queryByRole('button', { name: /Add this week’s ingredients/ })
    ).not.toBeInTheDocument();
  });

  it('moves to the viewer’s own week when none was asked for', () => {
    const other = weekDays(addDays(days[0], -7));
    render(
      <ToastProvider>
        <MealPlanWeek userId="u1" days={other} entries={[]} followToday />
      </ToastProvider>
    );
    expect(router.replace).toHaveBeenCalledWith(`/plan?week=${days[0]}`);
  });

  it('stays on a week that was asked for', () => {
    render(
      <ToastProvider>
        <MealPlanWeek userId="u1" days={weekDays(addDays(days[0], -7))} entries={[]} />
      </ToastProvider>
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('shows the server’s refusal when removing fails', async () => {
    actions.removeFromPlanAction.mockResolvedValue({ ok: false, error: 'Gone.' });
    const user = renderWeek([entry({})]);
    await user.click(screen.getByRole('button', { name: /^Remove Borscht from/ }));
    expect(actions.removeFromPlanAction).toHaveBeenCalledWith('e1');
    expect(await screen.findByText('Gone.')).toBeInTheDocument();
  });

  it('names who planned a shared meal and where, by display name', () => {
    renderWeek([
      entry({ id: 'own', title: 'Soup' }),
      entry({ id: 'mine', title: 'Pie', shared: true }),
      entry({ id: 'theirs', title: 'Stew', shared: true, mine: false, plannedBy: 'Olga' }),
      entry({ id: 'nameless', title: 'Kasha', shared: true, mine: false, plannedBy: null }),
    ]);
    expect(screen.getByText('From Family')).toBeInTheDocument();
    expect(screen.getByText('Shared in Family · planned by you')).toBeInTheDocument();
    expect(screen.getByText('Shared in Family · planned by Olga')).toBeInTheDocument();
    expect(screen.getByText('Shared in Family')).toBeInTheDocument();
  });

  it('offers removing only what the caller may remove', () => {
    renderWeek([
      entry({ id: 'mine', title: 'Pie', shared: true }),
      entry({ id: 'theirs', title: 'Stew', shared: true, mine: false, canRemove: false }),
      entry({ id: 'owned', title: 'Kasha', shared: true, mine: false, canRemove: true }),
    ]);
    expect(screen.getByRole('button', { name: /^Remove Pie from/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove Stew from/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Remove Kasha from/ })).toBeInTheDocument();
    // Anyone who sees it may log it.
    expect(screen.getByRole('button', { name: /^Cooked it: Stew/ })).toBeInTheDocument();
  });

  it('shows no filter chips without shared meals', () => {
    renderWeek([entry({})]);
    expect(screen.queryByRole('group', { name: 'Show' })).not.toBeInTheDocument();
  });

  it('filters to mine or one cookbook, and shops for what is shown', async () => {
    const flour = [
      { id: 'j', kind: 'item' as const, name: 'flour', quantity: '1', unit: null, note: null },
    ];
    const salt = [
      { id: 'k', kind: 'item' as const, name: 'salt', quantity: '1', unit: null, note: null },
    ];
    const user = renderWeek([
      entry({ id: 'own', title: 'Soup' }),
      entry({
        id: 'family',
        title: 'Pie',
        shared: true,
        mine: false,
        plannedBy: 'Olga',
        ingredients: flour,
      }),
      entry({
        id: 'friends',
        title: 'Stew',
        cookbookId: 'c2',
        cookbookName: 'Friends',
        shared: true,
        mine: false,
        plannedBy: 'Sam',
        ingredients: salt,
      }),
    ]);
    const chips = within(screen.getByRole('group', { name: 'Show' }));
    expect(chips.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'All',
      'Mine',
      'Family',
      'Friends',
    ]);
    expect(chips.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(chips.getByRole('button', { name: 'Mine' }));
    expect(screen.getByRole('link', { name: 'Soup' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Pie' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Stew' })).not.toBeInTheDocument();

    await user.click(chips.getByRole('button', { name: 'Family' }));
    expect(chips.getByRole('button', { name: 'Family' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('link', { name: 'Soup' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pie' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Stew' })).not.toBeInTheDocument();

    await settle();
    await user.click(screen.getByRole('button', { name: /Add this week’s ingredients/ }));
    await settle();
    const list = shoppingServer.items;
    expect(list.map((i) => i.name)).toEqual(['flour']);
  });

  // regression: a cookbook chip picked on one week came back on its own on a
  // later week after a week without that cookbook's meals.
  it('drops a cookbook filter once its shared meals are gone', async () => {
    const shared = entry({ id: 'family', title: 'Pie', shared: true, mine: false });
    const own = entry({ id: 'own', title: 'Soup' });
    const ui = (entries: PlanEntry[]) => (
      <ToastProvider>
        <MealPlanWeek userId="u1" days={days} entries={entries} />
      </ToastProvider>
    );
    const { rerender } = render(ui([own, shared]));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Family' }));
    expect(screen.queryByRole('link', { name: 'Soup' })).not.toBeInTheDocument();
    rerender(ui([own]));
    expect(screen.getByRole('link', { name: 'Soup' })).toBeInTheDocument();
    rerender(ui([own, shared]));
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Soup' })).toBeInTheDocument();
  });

  it("puts the week's ingredients on the person's shopping list", async () => {
    const user = renderWeek([entry({}), entry({ id: 'e2', day: days[0] })]);
    await settle();
    await user.click(screen.getByRole('button', { name: /Add this week’s ingredients/ }));
    await settle();
    const list = shoppingServer.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'beets', quantity: '4' });
    expect(await screen.findByText(/Added 2 ingredients/)).toBeInTheDocument();
  });
});

describe('AddToPlan', () => {
  function renderAdd() {
    render(
      <ToastProvider>
        <AddToPlan recipeId="r1" title="Borscht" cookbookName="Family" />
      </ToastProvider>
    );
    return userEvent.setup();
  }

  it('puts the recipe on the chosen day, today by default', async () => {
    actions.addToPlanAction.mockResolvedValue({ ok: true });
    const user = renderAdd();
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    const day = within(dialog).getByLabelText('Day');
    expect(day).toHaveValue(today);
    await user.click(within(dialog).getByRole('button', { name: 'Add to plan', hidden: true }));
    expect(actions.addToPlanAction).toHaveBeenCalledWith('r1', today, false);
    expect(await screen.findByText('Added to your plan')).toBeInTheDocument();
  });

  it('shares with the cookbook when chosen, and remembers the choice on this device', async () => {
    actions.addToPlanAction.mockResolvedValue({ ok: true });
    const user = renderAdd();
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    const justMe = within(dialog).getByRole('radio', { name: 'Just me', hidden: true });
    const everyone = within(dialog).getByRole('radio', {
      name: 'Everyone in Family',
      hidden: true,
    });
    expect(justMe).toBeChecked();
    await user.click(everyone);
    await user.click(within(dialog).getByRole('button', { name: 'Add to plan', hidden: true }));
    expect(actions.addToPlanAction).toHaveBeenCalledWith('r1', today, true);
    await screen.findByText('Added to your plan');

    // Opening it again starts from the last choice.
    await user.click(screen.getAllByRole('button', { name: 'Add to plan' })[0]);
    expect(
      within(dialog).getByRole('radio', { name: 'Everyone in Family', hidden: true })
    ).toBeChecked();
  });

  it('starts from "Just me" when nothing was chosen before', async () => {
    localStorage.setItem('cook:plan-share', 'garbage');
    const user = renderAdd();
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(within(dialog).getByRole('radio', { name: 'Just me', hidden: true })).toBeChecked();
  });

  it('keeps the dialog open with the error when the server refuses', async () => {
    actions.addToPlanAction.mockResolvedValue({ ok: false, error: 'Gone.' });
    const user = renderAdd();
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    await user.click(within(dialog).getByRole('button', { name: 'Add to plan', hidden: true }));
    await waitFor(() => expect(within(dialog).getByText('Gone.')).toBeInTheDocument());
  });
});
