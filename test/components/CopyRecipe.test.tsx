// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const copyRecipeAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/recipes/actions', () => ({ copyRecipeAction }));

const { CopyRecipe } = await import('@/components/recipes/CopyRecipe');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

beforeEach(() => {
  copyRecipeAction.mockReset();
});

const targets = [
  { id: 'mine', name: 'Mine', ownerName: null },
  { id: 'tara', name: 'Weekdays', ownerName: 'Tara' },
];

async function openDialog() {
  const user = userEvent.setup();
  render(<CopyRecipe recipeId="r1" title="Borscht" targets={targets} />);
  await user.click(screen.getByRole('button', { name: 'More recipe actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Copy to another cookbook' }));
  return user;
}

describe('CopyRecipe', () => {
  it('lists the given cookbooks, naming the owner of a shared one, and says what isn’t copied', async () => {
    await openDialog();
    const dialog = screen.getByRole('dialog', { name: 'Copy to another cookbook' });
    expect(dialog).toHaveAccessibleDescription(/with its photos\. The cook log isn’t copied/);
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Mine', 'Weekdays (Tara)']);
    expect(screen.getByRole('combobox', { name: 'Cookbook' })).toHaveValue('mine');
  });

  it('copies into the chosen cookbook', async () => {
    // On success the action redirects; hold it open to see the pending state.
    let finish = (_: unknown) => {};
    copyRecipeAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = await openDialog();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Cookbook' }), 'tara');
    await user.click(screen.getByRole('button', { name: 'Copy recipe' }));
    expect(copyRecipeAction).toHaveBeenCalledWith('r1', 'tara');
    expect(await screen.findByRole('button', { name: 'Copying…' })).toBeDisabled();
    finish(undefined);
  });

  it('shows the action’s refusal beside the picker and keeps the dialog open', async () => {
    copyRecipeAction.mockResolvedValue({
      error: 'You can only copy into a cookbook you can add recipes to.',
    });
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Copy recipe' }));
    expect(
      await screen.findByText('You can only copy into a cookbook you can add recipes to.')
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Cookbook' })).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    expect(screen.getByRole('dialog', { name: 'Copy to another cookbook' })).toBeInTheDocument();
  });

  it('sends the cookbook the select shows when a refresh drops the picked one', async () => {
    copyRecipeAction.mockResolvedValue({ error: 'Nope.' });
    const user = userEvent.setup();
    const { rerender } = render(<CopyRecipe recipeId="r1" title="Borscht" targets={targets} />);
    await user.click(screen.getByRole('button', { name: 'More recipe actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Copy to another cookbook' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Cookbook' }), 'tara');
    rerender(<CopyRecipe recipeId="r1" title="Borscht" targets={[targets[0]]} />);
    expect(screen.getByRole('combobox', { name: 'Cookbook' })).toHaveValue('mine');
    await user.click(screen.getByRole('button', { name: 'Copy recipe' }));
    expect(copyRecipeAction).toHaveBeenCalledWith('r1', 'mine');
    await screen.findByText('Nope.');
  });

  it('clears the error when closed and reopened', async () => {
    copyRecipeAction.mockResolvedValue({ error: 'Nope.' });
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Copy recipe' }));
    await screen.findByText('Nope.');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toBeEnabled());
    await user.click(cancel);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More recipe actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Copy to another cookbook' }));
    expect(screen.queryByText('Nope.')).not.toBeInTheDocument();
  });
});
