// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

vi.mock('@/app/(app)/cookbooks/actions', () => ({
  renameCookbookAction: vi.fn(async () => ({ error: null })),
  deleteCookbookAction: vi.fn(async () => ({ error: null })),
}));

const { CookbookActions } = await import('@/components/cookbooks/CookbookActions');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

describe('CookbookActions', () => {
  it('only arms Delete once the cookbook’s name is typed', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <CookbookActions cookbookId="c1" name="Family" />
      </ToastProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Cookbook actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete cookbook' }));

    const confirm = screen.getByRole('button', { name: 'Delete cookbook' });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Type “Family” to confirm' }), 'famil');
    expect(confirm).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Type “Family” to confirm' }), 'y');
    expect(confirm).toBeEnabled();
  });

  it('renames, then closes and confirms with a toast', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <CookbookActions cookbookId="c1" name="Family" />
      </ToastProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Cookbook actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const field = screen.getByRole('textbox', { name: 'Name' });
    await user.clear(field);
    await user.type(field, 'Our kitchen');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Cookbook renamed')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Rename cookbook' })).not.toBeInTheDocument();
  });
});

describe('CookbookActions, cancelling a delete', () => {
  it('closes and forgets what was typed', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <CookbookActions cookbookId="c1" name="Family" />
      </ToastProvider>
    );
    const open = async () => {
      await user.click(screen.getByRole('button', { name: 'Cookbook actions' }));
      await user.click(screen.getByRole('menuitem', { name: 'Delete cookbook' }));
    };
    await open();
    await user.type(screen.getByRole('textbox', { name: 'Type “Family” to confirm' }), 'Family');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await open();
    expect(screen.getByRole('textbox', { name: 'Type “Family” to confirm' })).toHaveValue('');
  });
});
