// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CookLogDialog } from '@/components/cookLog/CookLogDialog';
import { RatingBadge, StarRating, Stars } from '@/components/ui/StarRating';
import { ToastProvider } from '@/components/ui/Toast';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

function Picker() {
  const [value, setValue] = useState<number | null>(null);
  return <StarRating label="Rating" value={value} onChange={setValue} />;
}

describe('StarRating', () => {
  it('picks with a click, clears with a second click, moves with arrows', async () => {
    const user = userEvent.setup();
    render(<Picker />);
    await user.click(screen.getByRole('radio', { name: /^4 of 5/ }));
    expect(screen.getByRole('radio', { name: /^4 of 5/ })).toBeChecked();
    expect(screen.getByText('Very good')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: /^5 of 5/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^5 of 5/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('radio', { name: /^1 of 5/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /^1 of 5/ }));
    expect(screen.getByText('No rating')).toBeInTheDocument();
  });

  it('shows ratings with a text alternative', () => {
    render(
      <>
        <Stars value={3} />
        <RatingBadge rating={4.5} count={2} />
      </>
    );
    expect(screen.getByRole('img', { name: '3 out of 5' })).toBeInTheDocument();
    expect(screen.getByText('Rated 4.5 out of 5 from 2 ratings')).toBeInTheDocument();
  });
});

describe('CookLogDialog', () => {
  type OnSave = React.ComponentProps<typeof CookLogDialog>['onSave'];
  function setup(
    onSave: ReturnType<typeof vi.fn<OnSave>> = vi.fn<OnSave>(async () => ({ ok: true }))
  ) {
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <CookLogDialog
          open
          onClose={onClose}
          title="I cooked this"
          submitLabel="Add to the log"
          successMessage="Added to the cook log"
          onSave={onSave}
        />
      </ToastProvider>
    );
    return { onSave, onClose, user: userEvent.setup() };
  }

  it('starts on today, sends the entry, then closes with a toast', async () => {
    const { onSave, onClose, user } = setup();
    const date = screen.getByLabelText('When') as HTMLInputElement;
    expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await user.click(screen.getByRole('radio', { name: /^5 of 5/ }));
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'More garlic');
    await user.click(screen.getByRole('button', { name: 'Add to the log' }));
    expect(onSave).toHaveBeenCalledWith({ cookedOn: date.value, rating: 5, notes: 'More garlic' });
    expect(onClose).toHaveBeenCalled();
    expect(await screen.findByText('Added to the cook log')).toBeInTheDocument();
  });

  it('shows a field error from the server and stays open', async () => {
    const { onClose, user } = setup(
      vi.fn<OnSave>(async () => ({
        ok: false,
        error: 'Check the highlighted fields.',
        fieldErrors: { cookedOn: 'That’s in the future' },
      }))
    );
    await user.click(screen.getByRole('button', { name: 'Add to the log' }));
    expect(await screen.findByText('That’s in the future')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows a general error when nothing points at a field', async () => {
    const { user } = setup(
      vi.fn(async () => ({ ok: false as const, error: "This isn't available any more." }))
    );
    await user.click(screen.getByRole('button', { name: 'Add to the log' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("This isn't available any more.");
  });
});
