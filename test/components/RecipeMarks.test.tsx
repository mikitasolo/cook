// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

const setRecipeMarkAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/recipes/markActions', () => ({ setRecipeMarkAction }));

const { RecipeMarks } = await import('@/components/recipes/RecipeMarks');
const { MarkChips } = await import('@/components/recipes/MarkChips');

beforeEach(() => {
  setRecipeMarkAction.mockReset();
});

function renderMarks(initial: ('favorite' | 'want')[] = []) {
  render(
    <ToastProvider>
      <RecipeMarks recipeId="r1" initial={initial} />
    </ToastProvider>
  );
  return userEvent.setup();
}

describe('RecipeMarks', () => {
  it('shows each mark as a toggle button with its pressed state', () => {
    renderMarks(['want']);
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByRole('button', { name: 'Want to cook' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('flips at once, saves, and confirms', async () => {
    let resolve: (value: unknown) => void = () => {};
    setRecipeMarkAction.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = renderMarks();
    const favorite = screen.getByRole('button', { name: 'Favorite' });
    await user.click(favorite);
    expect(favorite).toHaveAttribute('aria-pressed', 'true');
    expect(setRecipeMarkAction).toHaveBeenCalledWith('r1', 'favorite', true);
    resolve({ marks: ['favorite'] });
    expect(await screen.findByText('Added to favorites')).toBeInTheDocument();
    expect(favorite).toHaveAttribute('aria-pressed', 'true');
  });

  it('takes a mark off', async () => {
    setRecipeMarkAction.mockResolvedValue({ marks: [] });
    const user = renderMarks(['want']);
    const want = screen.getByRole('button', { name: 'Want to cook' });
    await user.click(want);
    expect(setRecipeMarkAction).toHaveBeenCalledWith('r1', 'want', false);
    await waitFor(() => expect(want).toHaveAttribute('aria-pressed', 'false'));
  });

  it('puts the button back and says why when the server refuses', async () => {
    setRecipeMarkAction.mockResolvedValue({ error: "This recipe isn't available any more." });
    const user = renderMarks();
    const favorite = screen.getByRole('button', { name: 'Favorite' });
    await user.click(favorite);
    expect(await screen.findByText("This recipe isn't available any more.")).toBeInTheDocument();
    expect(favorite).toHaveAttribute('aria-pressed', 'false');
  });

  it('ignores another click on a mark while it saves, but saves the other mark', async () => {
    setRecipeMarkAction.mockReturnValue(new Promise(() => {}));
    const user = renderMarks();
    await user.click(screen.getByRole('button', { name: 'Favorite' }));
    await user.click(screen.getByRole('button', { name: 'Favorite' }));
    await user.click(screen.getByRole('button', { name: 'Want to cook' }));
    expect(setRecipeMarkAction.mock.calls).toEqual([
      ['r1', 'favorite', true],
      ['r1', 'want', true],
    ]);
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Want to cook' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('puts the button back when the request fails outright', async () => {
    setRecipeMarkAction.mockRejectedValue(new Error('offline'));
    const user = renderMarks();
    const favorite = screen.getByRole('button', { name: 'Favorite' });
    await user.click(favorite);
    expect(await screen.findByText(/Couldn’t save that/)).toBeInTheDocument();
    expect(favorite).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('MarkChips', () => {
  it('links to each filter, keeping the other parameters', () => {
    render(<MarkChips path="/cookbooks/c1" keep={{ tag: 'soup', sort: null }} active={null} />);
    expect(screen.getByRole('link', { name: 'Favorites' })).toHaveAttribute(
      'href',
      '/cookbooks/c1?tag=soup&mark=favorite'
    );
    expect(screen.getByRole('link', { name: 'Want to cook' })).toHaveAttribute(
      'href',
      '/cookbooks/c1?tag=soup&mark=want'
    );
  });

  it('marks the active filter and links it back to everything', () => {
    render(<MarkChips path="/search" keep={{ q: 'beet' }} active="want" />);
    const want = screen.getByRole('link', { name: 'Want to cook' });
    expect(want).toHaveAttribute('aria-current', 'true');
    expect(want).toHaveAttribute('href', '/search?q=beet');
    expect(screen.getByRole('link', { name: 'Favorites' })).not.toHaveAttribute('aria-current');
  });
});
