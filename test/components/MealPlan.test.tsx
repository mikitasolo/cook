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
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { ToastProvider } = await import('@/components/ui/Toast');
const { MealPlanWeek } = await import('@/components/mealPlan/MealPlanWeek');
const { AddToPlan } = await import('@/components/mealPlan/AddToPlan');

const today = todayIn();
const days = weekDays(weekStart(today));
const KEY = 'cook:shopping-list:u1';

function entry(over: Partial<PlanEntry>): PlanEntry {
  return {
    id: 'e1',
    day: today,
    cooked: false,
    recipeId: 'r1',
    title: 'Borscht',
    cookbookName: 'Family',
    ingredients: [{ id: 'i', kind: 'item', name: 'beets', quantity: '2', unit: null, note: null }],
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

beforeEach(() => {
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
    await user.click(screen.getByRole('button', { name: /Add this week’s ingredients/ }));
    const list = JSON.parse(localStorage.getItem(KEY)!);
    expect(list.map((i: { name: string }) => i.name)).toEqual(['beets']);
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

  it("puts the week's ingredients on this browser's shopping list", async () => {
    const user = renderWeek([entry({}), entry({ id: 'e2', day: days[0] })]);
    await user.click(screen.getByRole('button', { name: /Add this week’s ingredients/ }));
    const list = JSON.parse(localStorage.getItem(KEY)!);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'beets', quantity: '4' });
    expect(await screen.findByText(/Added 2 ingredients/)).toBeInTheDocument();
  });
});

describe('AddToPlan', () => {
  function renderAdd() {
    render(
      <ToastProvider>
        <AddToPlan recipeId="r1" title="Borscht" />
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
    expect(actions.addToPlanAction).toHaveBeenCalledWith('r1', today);
    expect(await screen.findByText('Added to your plan')).toBeInTheDocument();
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
