// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

const deleteRecipeAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/recipes/actions', () => ({ deleteRecipeAction }));
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { RecipeActions } = await import('@/components/recipes/RecipeActions');
const { RecipeCard } = await import('@/components/recipes/RecipeCard');
const { RecipeForm, EMPTY_DRAFT } = await import('@/components/recipes/RecipeForm');
const { LineList } = await import('@/components/recipes/LineList');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
beforeEach(() => deleteRecipeAction.mockReset());

describe('RecipeActions', () => {
  it('links to Edit, and deletes only after confirming', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <RecipeActions recipeId="r1" title="Borscht" />
      </ToastProvider>
    );
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/recipes/r1/edit');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this recipe?' });
    expect(dialog).toHaveAccessibleDescription(/“Borscht” is deleted for everyone/);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(deleteRecipeAction).not.toHaveBeenCalled();
  });

  it('says so in a toast when the delete is refused', async () => {
    deleteRecipeAction.mockResolvedValue({ error: 'Only the owner and editors…' });
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <RecipeActions recipeId="r1" title="Borscht" />
      </ToastProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete recipe' }));
    expect(deleteRecipeAction).toHaveBeenCalledWith('r1');
    expect(await screen.findByText('Only the owner and editors…')).toBeInTheDocument();
  });
});

describe('RecipeCard', () => {
  it('shows total time and ingredient count when known', () => {
    render(
      <RecipeCard
        recipe={{
          id: 'r1',
          title: 'plov',
          description: null,
          prepMinutes: 20,
          cookMinutes: 70,
          ingredientCount: 1,
          stats: { timesCooked: 0, lastCookedOn: null, averageRating: null, ratingCount: 0 },
          tags: [],
          createdAt: new Date(),
          cover: null,
        }}
      />
    );
    expect(screen.getByRole('link', { name: 'plov' })).toHaveAttribute('href', '/recipes/r1');
    expect(screen.getByText('1 h 30 min')).toBeInTheDocument();
    expect(screen.getByText('1 ingredient')).toBeInTheDocument();
    expect(screen.getByText('P')).toBeInTheDocument(); // the placeholder initial
  });

  it('leaves out what it doesn’t know', () => {
    render(
      <RecipeCard
        recipe={{
          id: 'r2',
          title: 'Tea',
          description: null,
          prepMinutes: null,
          cookMinutes: null,
          ingredientCount: 0,
          stats: { timesCooked: 0, lastCookedOn: null, averageRating: null, ratingCount: 0 },
          tags: [],
          createdAt: new Date(),
          cover: null,
        }}
      />
    );
    expect(screen.queryByText(/min|ingredient/)).not.toBeInTheDocument();
  });
});

describe('LineList drag and drop', () => {
  it('moves a dragged line to where it is dropped', () => {
    const onChange = vi.fn();
    render(
      <LineList
        lines={[{ id: 'a' }, { id: 'b' }, { id: 'c' }]}
        onChange={onChange}
        describe={(line) => `Line ${line.id}`}
        renderLine={(line) => <span>{line.id}</span>}
      />
    );
    const items = screen.getAllByRole('listitem');
    fireEvent.dragStart(screen.getByRole('button', { name: 'Reorder Line a' }), {
      dataTransfer: { effectAllowed: '' },
    });
    fireEvent.dragOver(items[2]);
    fireEvent.drop(items[2]);
    expect(onChange).toHaveBeenCalledWith([{ id: 'b' }, { id: 'c' }, { id: 'a' }]);
  });
});

describe('RecipeForm sections, details and pasted ingredients', () => {
  it('collects sections, numbers, notes, source and a pasted ingredient list', async () => {
    const onSave = vi.fn(async (_draft: unknown) => undefined);
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <RecipeForm
          initial={EMPTY_DRAFT}
          onSave={onSave}
          cancelHref="/x"
          submitLabel="Save recipe"
        />
      </ToastProvider>
    );

    await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'Plov');
    await user.type(screen.getByRole('textbox', { name: 'Short description' }), 'Feast');
    await user.type(screen.getByRole('textbox', { name: 'Servings' }), '6');
    await user.type(screen.getByRole('textbox', { name: 'Prep, min' }), '20');
    await user.type(screen.getByRole('textbox', { name: 'Cook, min' }), '90');

    await user.click(screen.getByRole('button', { name: 'Paste a list' }));
    const dialog = screen.getByRole('dialog', { name: 'Paste a list of ingredients' });
    await user.type(within(dialog).getByRole('textbox'), '1 kg rice{enter}500 g lamb');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));

    const ingredientButtons = screen.getAllByRole('button', { name: 'Add section' });
    await user.click(ingredientButtons[0]);
    await user.type(screen.getByRole('textbox', { name: 'Section title, line 3' }), 'Garnish');
    const first = screen.getByRole('textbox', { name: 'Ingredient 1' });
    await user.clear(first);
    await user.type(first, '2 kg rice');
    await user.click(ingredientButtons[1]);
    await user.type(screen.getAllByRole('textbox', { name: /Section title/ }).at(-1)!, 'Serving');
    await user.type(screen.getByRole('textbox', { name: 'Step 1' }), 'Cook.');
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'Use a kazan.');
    await user.type(screen.getByRole('textbox', { name: 'Source' }), 'https://example.com');
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    const draft = onSave.mock.calls[0][0] as typeof EMPTY_DRAFT;
    expect(draft).toMatchObject({
      title: 'Plov',
      description: 'Feast',
      servings: '6',
      prepMinutes: '20',
      cookMinutes: '90',
      notes: 'Use a kazan.',
      sourceUrl: 'https://example.com',
    });
    expect(
      draft.ingredients.map((l) =>
        l.kind === 'item' ? `${l.quantity} ${l.unit} ${l.name}` : `# ${l.title}`
      )
    ).toEqual(['2 kg rice', '500 g lamb', '# Garnish']);
    expect(draft.steps.map((l) => (l.kind === 'step' ? l.text : `# ${l.title}`))).toEqual([
      'Cook.',
      '# Serving',
    ]);
  });

  it('can keep editing instead of discarding', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <RecipeForm initial={EMPTY_DRAFT} onSave={vi.fn()} cancelHref="/x" submitLabel="Save" />
      </ToastProvider>
    );
    await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'X');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Recipe name' })).toHaveValue('X');
  });
});

describe('RecipeForm, discarding with fresh uploads', () => {
  it('hands back photos uploaded in this form when the changes are discarded', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === '/api/photos'
        ? new Response(JSON.stringify({ id: 'fresh1', url: '/p.webp', width: 1, height: 1 }), {
            status: 201,
          })
        : new Response(null, { status: 204 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <RecipeForm initial={EMPTY_DRAFT} onSave={vi.fn()} cancelHref="/x" submitLabel="Save" />
      </ToastProvider>
    );
    await user.upload(
      screen.getByLabelText('Add photos'),
      new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    );
    await screen.findByRole('img', { name: 'Cover photo' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/photos/fresh1', {
      method: 'DELETE',
      keepalive: true,
    });
    vi.unstubAllGlobals();
  });
});
