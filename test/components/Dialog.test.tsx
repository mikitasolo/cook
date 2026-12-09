// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Dialog } from '@/components/ui/Dialog';

// jsdom has <dialog> but not showModal/close.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

describe('Dialog', () => {
  it('opens as a labelled, described modal and closes from its button', async () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Delete this recipe?" description="Can't be undone." />
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete this recipe?' });
    expect(dialog).toHaveAccessibleDescription("Can't be undone.");
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks the parent to close on Escape (cancel) and on a backdrop click', () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Rename" />);
    const dialog = screen.getByRole('dialog');
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('cannot be dismissed while busy', () => {
    const onClose = vi.fn();
    render(<Dialog open busy onClose={onClose} title="Saving" />);
    const dialog = screen.getByRole('dialog');
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    fireEvent.click(dialog);
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes the native dialog when open turns false', () => {
    const { rerender } = render(<Dialog open onClose={() => {}} title="Rename" />);
    rerender(<Dialog open={false} onClose={() => {}} title="Rename" />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
