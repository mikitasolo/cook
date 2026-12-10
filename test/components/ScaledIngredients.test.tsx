// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScaledIngredients, ServingsStepper } from '@/components/recipes/ScaledIngredients';
import type { IngredientLine } from '@/lib/recipes/types';

// The shopping list button loads the list through server actions.
vi.mock('@/app/(app)/shopping-list/actions', async () =>
  (await import('./fakeShoppingServer')).fakeShoppingActions()
);

const lines: IngredientLine[] = [
  { id: 'a', kind: 'item', quantity: '1', unit: 'cup', name: 'flour', note: null },
  { id: 'b', kind: 'item', quantity: '1/2', unit: 'tsp', name: 'salt', note: null },
  { id: 'c', kind: 'item', quantity: 'a pinch', unit: null, name: 'pepper', note: null },
  { id: 'd', kind: 'item', quantity: '2', unit: 'cloves', name: 'garlic', note: null },
];

beforeEach(() => localStorage.clear());

describe('ServingsStepper', () => {
  it('steps up and down and offers a way back', async () => {
    const calls: number[] = [];
    const { rerender } = render(
      <ServingsStepper value={4} base={4} onChange={(n) => calls.push(n)} />
    );
    expect(screen.queryByRole('button', { name: /back to/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More servings' }));
    await userEvent.click(screen.getByRole('button', { name: 'Fewer servings' }));
    expect(calls).toEqual([5, 3]);
    rerender(<ServingsStepper value={6} base={4} onChange={(n) => calls.push(n)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Back to 4' }));
    expect(calls.at(-1)).toBe(4);
  });

  it('stops at 1 and at the recipe maximum', () => {
    const { rerender } = render(<ServingsStepper value={1} base={4} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Fewer servings' })).toBeDisabled();
    rerender(<ServingsStepper value={99} base={4} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'More servings' })).toBeDisabled();
  });
});

describe('ScaledIngredients', () => {
  it('shows the recipe as written until servings change, then scales and never touches the lines', async () => {
    render(<ScaledIngredients recipeId="r1" baseServings={4} lines={lines} />);
    expect(screen.getByText(/1 cup/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fewer servings' }));
    await userEvent.click(screen.getByRole('button', { name: 'Fewer servings' }));
    expect(screen.getByRole('status')).toHaveTextContent('2');
    expect(screen.getByText(/½ cup/)).toBeInTheDocument();
    expect(screen.getByText(/¼ tsp/)).toBeInTheDocument();
    expect(screen.getByText(/a pinch/)).toBeInTheDocument();
    expect(screen.getByText(/1 cloves/)).toBeInTheDocument();
    expect(lines[0]).toMatchObject({ quantity: '1', unit: 'cup' });
    await userEvent.click(screen.getByRole('button', { name: 'Back to 4' }));
    expect(screen.getByText(/1 cup/)).toBeInTheDocument();
  });

  it('converts units from the select', async () => {
    render(<ScaledIngredients recipeId="r1" baseServings={4} lines={lines} />);
    await userEvent.selectOptions(screen.getByLabelText('Units'), 'metric');
    expect(screen.getByText(/240 ml/)).toBeInTheDocument();
    expect(screen.getByText(/2\.5 ml/)).toBeInTheDocument();
    expect(screen.getByText(/2 cloves/)).toBeInTheDocument();
  });

  it('remembers the choice in this browser, for cook mode', async () => {
    const { unmount } = render(<ScaledIngredients recipeId="r1" baseServings={4} lines={lines} />);
    await userEvent.click(screen.getByRole('button', { name: 'More servings' }));
    await userEvent.selectOptions(screen.getByLabelText('Units'), 'metric');
    unmount();
    render(<ScaledIngredients recipeId="r1" baseServings={4} lines={lines} />);
    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(screen.getByLabelText('Units')).toHaveValue('metric');
    expect(screen.getByText(/300 ml/)).toBeInTheDocument();
  });

  it("drops a saved count when the recipe's own servings have changed", () => {
    localStorage.setItem('cook:scale:r1', '{"servings":8,"base":4,"system":"original"}');
    render(<ScaledIngredients recipeId="r1" baseServings={8} lines={lines} />);
    expect(screen.getByRole('status')).toHaveTextContent('8');
    expect(screen.getByText(/1 cup/)).toBeInTheDocument();
  });

  it('ignores a damaged saved choice', () => {
    localStorage.setItem('cook:scale:r1', '{"servings":"lots","system":"imperial"}');
    render(<ScaledIngredients recipeId="r1" baseServings={4} lines={lines} />);
    expect(screen.getByRole('status')).toHaveTextContent('4');
    expect(screen.getByLabelText('Units')).toHaveValue('original');
  });

  it('has no stepper without servings, and no unit select without convertible units', () => {
    render(
      <ScaledIngredients
        recipeId="r2"
        baseServings={null}
        lines={[
          { id: 'x', kind: 'item', quantity: '2', unit: 'cloves', name: 'garlic', note: null },
        ]}
      />
    );
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByLabelText('Units')).toBeNull();
    expect(screen.getByText(/2 cloves/)).toBeInTheDocument();
  });
});
