// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const createCookbookAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/cookbooks/actions', () => ({ createCookbookAction }));

const { NewCookbookButton } = await import('@/components/cookbooks/NewCookbookButton');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

describe('NewCookbookButton', () => {
  it('opens a dialog, sends the name, and shows the error it gets back', async () => {
    createCookbookAction.mockResolvedValue({ error: 'Give it a name' });
    const user = userEvent.setup();
    render(<NewCookbookButton />);

    await user.click(screen.getByRole('button', { name: 'New cookbook' }));
    expect(screen.getByRole('dialog', { name: 'New cookbook' })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Baking');
    await user.click(screen.getByRole('button', { name: 'Create cookbook' }));

    expect(createCookbookAction).toHaveBeenCalledOnce();
    expect((createCookbookAction.mock.calls[0][1] as FormData).get('name')).toBe('Baking');
    expect(await screen.findByText('Give it a name')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
