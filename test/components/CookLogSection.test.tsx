// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

const actions = vi.hoisted(() => ({
  addCookLogAction: vi.fn(),
  updateCookLogAction: vi.fn(),
  deleteCookLogAction: vi.fn(),
}));
vi.mock('@/app/(app)/recipes/cookLogActions', () => actions);

const { CookLogSection } = await import('@/components/cookLog/CookLogSection');
const { CookLogButton } = await import('@/components/cookLog/CookLogButton');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  Object.values(actions).forEach((fn) => fn.mockReset());
});

const entries = [
  {
    id: 'l1',
    cookedOn: '2026-12-03',
    rating: 5,
    notes: 'Perfect',
    cookName: 'Vera Viewer',
    mine: true,
    photos: [
      { id: 'ph1', url: '/p/ph1.webp', width: 10, height: 10 },
      { id: 'ph2', url: '/p/ph2.webp', width: 10, height: 10 },
    ],
  },
  {
    id: 'l2',
    cookedOn: '2025-11-01',
    rating: null,
    notes: null,
    cookName: null,
    mine: false,
    photos: [],
  },
];
const stats = { timesCooked: 2, lastCookedOn: '2026-12-03', averageRating: 5, ratingCount: 1 };

function renderSection(role: 'owner' | 'editor' | 'viewer') {
  return render(
    <ToastProvider>
      <CookLogSection
        entries={entries}
        stats={stats}
        role={role}
        viewerId="me"
        currentYear={2026}
      />
    </ToastProvider>
  );
}

describe('CookLogSection', () => {
  it('summarises and lists the history, naming people, marking yours', () => {
    renderSection('viewer');
    expect(screen.getByText('Cooked 2 times · last on 3 Dec')).toBeInTheDocument();
    expect(screen.getByText('Rated 5.0 out of 5 from 1 rating')).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Vera Viewer (you)3 Dec');
    expect(items.at(-1)).toHaveTextContent('Someone1 Nov 2025');
  });

  it('gives you Edit and Delete on yours, nothing on others’ unless you own the cookbook', async () => {
    const user = userEvent.setup();
    const { unmount } = renderSection('editor');
    expect(screen.getAllByRole('button', { name: 'Entry actions' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Entry actions' }));
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
    unmount();

    renderSection('owner');
    const menus = screen.getAllByRole('button', { name: 'Entry actions' });
    expect(menus).toHaveLength(2);
    await user.click(menus[1]);
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  });

  it('invites the first log when there is none', () => {
    render(
      <CookLogSection
        entries={[]}
        stats={{ timesCooked: 0, lastCookedOn: null, averageRating: null, ratingCount: 0 }}
        role="viewer"
        viewerId="me"
        currentYear={2026}
      />
    );
    expect(screen.getByText(/Nobody has logged this one yet/)).toBeInTheDocument();
  });

  it('shows an entry’s photos as thumbnails that open full size', () => {
    renderSection('viewer');
    const photos = screen.getAllByRole('list', { name: 'Photos' });
    expect(photos).toHaveLength(1);
    const links = within(photos[0]).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/p/ph1.webp', '/p/ph2.webp']);
    expect(within(links[0]).getByRole('img')).toHaveAccessibleName('Photo 1 of 2, full size');
  });

  it('edits an entry with its values filled in', async () => {
    actions.updateCookLogAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderSection('viewer');
    await user.click(screen.getByRole('button', { name: 'Entry actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit entry' });
    expect(within(dialog).getByRole('textbox', { name: 'Notes' })).toHaveValue('Perfect');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(actions.updateCookLogAction).toHaveBeenCalledWith('l1', {
      cookedOn: '2026-12-03',
      rating: 5,
      notes: 'Perfect',
      photos: entries[0].photos,
    });
    expect(await screen.findByText('Entry updated')).toBeInTheDocument();
  });

  it('deletes after confirming, and reports a refusal', async () => {
    actions.deleteCookLogAction.mockResolvedValueOnce({
      ok: false,
      error: 'You can only change your own entries.',
    });
    const user = userEvent.setup();
    renderSection('viewer');
    await user.click(screen.getByRole('button', { name: 'Entry actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete entry' }));
    expect(actions.deleteCookLogAction).toHaveBeenCalledWith('l1');
    expect(await screen.findByText('You can only change your own entries.')).toBeInTheDocument();
  });
});

describe('CookLogButton', () => {
  it('opens the log dialog and adds to the right recipe', async () => {
    actions.addCookLogAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <CookLogButton recipeId="r1" />
      </ToastProvider>
    );
    await user.click(screen.getByRole('button', { name: 'I cooked this' }));
    await user.click(screen.getByRole('button', { name: 'Add to the log' }));
    expect(actions.addCookLogAction).toHaveBeenCalledWith(
      'r1',
      expect.objectContaining({ rating: null })
    );
  });
});
