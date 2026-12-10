// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const deleteAccountAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/account/actions', () => ({ deleteAccountAction }));

const { DeleteAccount } = await import('@/components/account/DeleteAccount');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

beforeEach(() => {
  deleteAccountAction.mockReset().mockResolvedValue({ error: null });
});

const LABEL = 'Type “delete my account” to confirm';

async function openDialog(owned: { id: string; name: string; memberCount: number }[] = []) {
  const user = userEvent.setup();
  render(<DeleteAccount ownedCookbooks={owned} />);
  await user.click(screen.getByRole('button', { name: 'Delete account' }));
  return { user, dialog: screen.getByRole('dialog', { name: 'Delete your account?' }) };
}

describe('DeleteAccount', () => {
  it('only arms the delete once the phrase is typed', async () => {
    const { user, dialog } = await openDialog();
    const confirm = within(dialog).getByRole('button', { name: 'Delete my account' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: LABEL }), 'delete my');
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: LABEL }), ' Account');
    expect(confirm).toBeEnabled();

    await user.click(confirm);
    await waitFor(() => expect(deleteAccountAction).toHaveBeenCalledOnce());
    const formData = deleteAccountAction.mock.calls[0][1] as FormData;
    expect(formData.get('confirmation')).toBe('delete my Account');
  });

  it('names every cookbook that goes, and warns which are shared', async () => {
    const { dialog } = await openDialog([
      { id: 'a', name: 'Alone', memberCount: 0 },
      { id: 'f', name: 'Family', memberCount: 3 },
    ]);
    expect(within(dialog).getByText(/Your cookbooks are deleted/)).toBeInTheDocument();
    const items = within(dialog).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Alone',
      'Familyalso gone for the 3 people it’s shared with',
    ]);
    expect(within(dialog).getByText(/stay there, shown as added by “Someone”/)).toBeInTheDocument();
  });

  it('says so when there are no cookbooks to lose', async () => {
    const { dialog } = await openDialog();
    expect(within(dialog).getByText('You don’t own any cookbooks.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('list')).toBeNull();
  });

  it('shows the action’s error', async () => {
    deleteAccountAction.mockResolvedValue({ error: 'Type “delete my account” to confirm' });
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByRole('textbox', { name: LABEL }), 'delete my account');
    await user.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    expect(
      await within(dialog).findByText('Type “delete my account” to confirm', { selector: 'p' })
    ).toBeInTheDocument();
  });

  it('doesn’t show an old error after closing and reopening', async () => {
    deleteAccountAction.mockResolvedValue({ error: 'Type “delete my account” to confirm' });
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByRole('textbox', { name: LABEL }), 'delete my account');
    await user.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    await within(dialog).findByText('Type “delete my account” to confirm', { selector: 'p' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.queryByText('Type “delete my account” to confirm', { selector: 'p' })).toBeNull();
  });

  it('clears what was typed on cancel', async () => {
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByRole('textbox', { name: LABEL }), 'delete my account');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.getByRole('textbox', { name: LABEL })).toHaveValue('');
    expect(deleteAccountAction).not.toHaveBeenCalled();
  });
});
