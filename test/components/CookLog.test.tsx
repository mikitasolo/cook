// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CookLogDialog } from '@/components/cookLog/CookLogDialog';
import { RatingBadge, StarRating, Stars } from '@/components/ui/StarRating';
import { ToastProvider } from '@/components/ui/Toast';

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

afterEach(() => vi.unstubAllGlobals());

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
    expect(onSave).toHaveBeenCalledWith({
      cookedOn: date.value,
      rating: 5,
      notes: 'More garlic',
      photos: [],
    });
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

  function stubUploads() {
    let n = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      n += 1;
      const photo = { id: `p${n}`, url: `/p/p${n}.webp`, width: 10, height: 10 };
      return new Response(JSON.stringify(photo), { status: 201 });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }
  const dish = () => new File(['x'], 'dish.jpg', { type: 'image/jpeg' });

  it('sends uploaded photos with the entry and keeps them', async () => {
    const fetchMock = stubUploads();
    const { onSave, user } = setup();
    await user.upload(screen.getByLabelText('Add photos'), dish());
    expect(await screen.findByRole('img', { name: 'Photo 1' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add to the log' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ photos: [expect.objectContaining({ id: 'p1' })] })
    );
    expect(fetchMock).not.toHaveBeenCalledWith('/api/photos/p1', expect.anything());
  });

  it('hands back uploads when closed without saving', async () => {
    const fetchMock = stubUploads();
    const { onClose, user } = setup();
    await user.upload(screen.getByLabelText('Add photos'), dish());
    await screen.findByRole('img', { name: 'Photo 1' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/photos/p1',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('takes at most three photos', async () => {
    stubUploads();
    const { user } = setup();
    await user.upload(screen.getByLabelText('Add photos'), [dish(), dish(), dish()]);
    expect(await screen.findByRole('img', { name: 'Photo 3' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Add photos')).not.toBeInTheDocument();
    expect(screen.queryByText('Cover')).not.toBeInTheDocument();
  });

  // regression: the dialog stays mounted, so its draft kept the entry as it
  // was when first opened; a second edit could drop a photo just saved.
  it('starts each opening from the entry as it is now', async () => {
    const props = {
      onClose: vi.fn(),
      title: 'Edit entry',
      submitLabel: 'Save',
      successMessage: 'Entry updated',
      onSave: vi.fn<OnSave>(async () => ({ ok: true })),
    };
    const before = { cookedOn: '2026-12-01', rating: null, notes: 'First', photos: [] };
    const after = { ...before, notes: 'Second' };
    const { rerender } = render(
      <ToastProvider>
        <CookLogDialog open initial={before} {...props} />
      </ToastProvider>
    );
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('First');
    rerender(
      <ToastProvider>
        <CookLogDialog open={false} initial={after} {...props} />
      </ToastProvider>
    );
    rerender(
      <ToastProvider>
        <CookLogDialog open initial={after} {...props} />
      </ToastProvider>
    );
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('Second');
  });

  it('holds the save while a photo is uploading', async () => {
    let finish = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            const photo = { id: 'p1', url: '/p/p1.webp', width: 10, height: 10 };
            finish = () => resolve(new Response(JSON.stringify(photo), { status: 201 }));
          })
      )
    );
    const { user } = setup();
    await user.upload(screen.getByLabelText('Add photos'), dish());
    expect(screen.getByRole('button', { name: 'Add to the log' })).toBeDisabled();
    finish();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Add to the log' })).toBeEnabled()
    );
  });

  it('shows a general error when nothing points at a field', async () => {
    const { user } = setup(
      vi.fn(async () => ({ ok: false as const, error: "This isn't available any more." }))
    );
    await user.click(screen.getByRole('button', { name: 'Add to the log' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("This isn't available any more.");
  });
});
