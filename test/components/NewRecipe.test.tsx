// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ImportRecipeResult } from '@/app/(app)/recipes/importActions';
import { NewRecipe } from '@/components/recipes/NewRecipe';
import type { RecipeDraft } from '@/components/recipes/RecipeForm';
import { ToastProvider } from '@/components/ui/Toast';
import type { PhotoView } from '@/lib/photos/data';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => vi.unstubAllGlobals());

const imported: Extract<ImportRecipeResult, { ok: true }> = {
  ok: true,
  shortened: false,
  host: 'blog.example',
  photo: null,
  photoNote: null,
  recipe: {
    title: 'Borscht',
    description: 'Deep red',
    servings: '6',
    prepMinutes: '20',
    cookMinutes: '90',
    ingredients: [
      { kind: 'item', id: 'i1', quantity: '1½', unit: 'tbsp', name: 'sugar', note: null },
    ],
    steps: [{ kind: 'step', id: 's1', text: 'Simmer.' }],
    notes: '',
    sourceUrl: 'https://blog.example/borscht',
    tags: ['soup'],
  },
};

function setup(answer: ImportRecipeResult = imported) {
  const importRecipe = vi.fn(async (_url: string) => answer);
  const onSave = vi.fn(async (_draft: RecipeDraft) => undefined);
  render(
    <ToastProvider>
      <NewRecipe
        importRecipe={importRecipe}
        onSave={onSave}
        cancelHref="/cookbooks/c1"
        tagSuggestions={[]}
      />
    </ToastProvider>
  );
  return { importRecipe, onSave, user: userEvent.setup() };
}

describe('NewRecipe import', () => {
  it('fills the form from the page, for the person to check and save', async () => {
    const { importRecipe, onSave, user } = setup();
    await user.type(
      screen.getByLabelText('Import from a web page'),
      ' https://blog.example/borscht '
    );
    await user.click(screen.getByRole('button', { name: 'Import' }));

    expect(importRecipe).toHaveBeenCalledWith('https://blog.example/borscht');
    expect(await screen.findByDisplayValue('Borscht')).toBeInTheDocument();
    expect(screen.getByDisplayValue('1½ tbsp sugar')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Simmer.')).toBeInTheDocument();
    expect(
      screen.getByText('Filled in from blog.example. Check everything before you save.')
    ).toHaveAttribute('role', 'status');
    // Nothing is saved until the person says so.
    expect(onSave).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Borscht', sourceUrl: 'https://blog.example/borscht' })
    );
  });

  it('shows the server’s answer when the import fails, keeping the form as it was', async () => {
    const { user } = setup({ ok: false, error: 'Couldn’t find a recipe on that page.' });
    await user.type(screen.getByLabelText('Recipe name'), 'Mine');
    await user.type(screen.getByLabelText('Import from a web page'), 'https://x.example/');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Couldn’t find a recipe on that page.')).toBeInTheDocument();
    expect(screen.getByLabelText('Import from a web page')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByDisplayValue('Mine')).toBeInTheDocument();
  });

  it('counts an imported draft as unsaved: Cancel asks first', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Import from a web page'), 'https://blog.example/b');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    await screen.findByDisplayValue('Borscht');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Discard your changes?')).toBeInTheDocument();
  });

  it('says when long parts were shortened to fit', async () => {
    const { user } = setup({ ...imported, shortened: true });
    await user.type(screen.getByLabelText('Import from a web page'), 'https://blog.example/b');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText(/Some long parts were shortened to fit\./)).toBeInTheDocument();
  });

  it('shows a message, not a crash, when the server call itself fails', async () => {
    const importRecipe = vi.fn(async () => {
      throw new Error('network');
    });
    render(
      <ToastProvider>
        <NewRecipe
          importRecipe={importRecipe}
          onSave={vi.fn()}
          cancelHref="/cookbooks/c1"
          tagSuggestions={[]}
        />
      </ToastProvider>
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Import from a web page'), 'https://blog.example/b');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(
      await screen.findByText('Couldn’t import that page. Try again in a moment.')
    ).toBeInTheDocument();
  });

  it('asks for a link before calling the server', async () => {
    const { importRecipe, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(screen.getByText('Paste a web address starting with https://')).toBeInTheDocument();
    expect(importRecipe).not.toHaveBeenCalled();
  });
});

describe('NewRecipe import with the page’s photo', () => {
  const photo = (id: string): PhotoView => ({ id, url: `/p/${id}.webp`, width: 10, height: 10 });
  const releases = () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 })
    );
    vi.stubGlobal('fetch', fetchMock);
    return () =>
      fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE').map(([url]) => url);
  };

  async function importOnce(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Import from a web page'), 'https://blog.example/b');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    await screen.findByDisplayValue('Borscht');
  }

  it('puts the re-hosted photo in the form as the cover and saves it by id', async () => {
    const { onSave, user } = setup({ ...imported, photo: photo('ph1') });
    await importOnce(user);
    expect(screen.getByAltText('Cover photo')).toHaveAttribute('src', '/p/ph1.webp');
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ photos: [photo('ph1')] }));
  });

  it('hands the imported photo back when it is removed before saving', async () => {
    const released = releases();
    const { user } = setup({ ...imported, photo: photo('ph1') });
    await importOnce(user);
    await user.click(screen.getByRole('button', { name: 'Remove cover photo' }));
    expect(screen.queryByAltText('Cover photo')).not.toBeInTheDocument();
    expect(released()).toEqual(['/api/photos/ph1']);
  });

  it('hands the imported photo back when the draft is discarded', async () => {
    const released = releases();
    const { user } = setup({ ...imported, photo: photo('ph1') });
    await importOnce(user);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(released()).toEqual(['/api/photos/ph1']);
  });

  it('hands the last import’s photo back when another import replaces the form', async () => {
    const released = releases();
    const importRecipe = vi
      .fn<(url: string) => Promise<ImportRecipeResult>>()
      .mockResolvedValueOnce({ ...imported, photo: photo('ph1') })
      .mockResolvedValueOnce({ ...imported, photo: photo('ph2') });
    render(
      <ToastProvider>
        <NewRecipe
          importRecipe={importRecipe}
          onSave={vi.fn()}
          cancelHref="/cookbooks/c1"
          tagSuggestions={[]}
        />
      </ToastProvider>
    );
    const user = userEvent.setup();
    await importOnce(user);
    await user.type(screen.getByLabelText('Import from a web page'), 'https://blog.example/c');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByAltText('Cover photo')).toHaveAttribute('src', '/p/ph2.webp');
    expect(released()).toEqual(['/api/photos/ph1']);
  });

  it('hands back photos uploaded by hand too when another import replaces the form', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? new Response(JSON.stringify(photo('mine')), { status: 201 })
        : new Response(null, { status: 204 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const importRecipe = vi
      .fn<(url: string) => Promise<ImportRecipeResult>>()
      .mockResolvedValueOnce({ ...imported, photo: photo('ph1') })
      .mockResolvedValueOnce({ ...imported, photo: null });
    render(
      <ToastProvider>
        <NewRecipe
          importRecipe={importRecipe}
          onSave={vi.fn()}
          cancelHref="/cookbooks/c1"
          tagSuggestions={[]}
        />
      </ToastProvider>
    );
    const user = userEvent.setup();
    await importOnce(user);
    await user.upload(
      screen.getByLabelText('Add photos'),
      new File(['x'], 'dish.jpg', { type: 'image/jpeg' })
    );
    expect(await screen.findByAltText('Photo 2')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Import from a web page'), 'https://blog.example/c');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    await screen.findByText(/Filled in from blog\.example\./);
    expect(screen.queryByAltText('Cover photo')).not.toBeInTheDocument();
    const released = fetchMock.mock.calls
      .filter(([, init]) => init?.method === 'DELETE')
      .map(([url]) => url)
      .sort();
    expect(released).toEqual(['/api/photos/mine', '/api/photos/ph1']);
  });

  it('fills the form without a photo, and says so, when the photo didn’t come', async () => {
    const note = 'The page’s photo couldn’t be brought over. You can add one below.';
    const { user } = setup({ ...imported, photoNote: note });
    await importOnce(user);
    expect(screen.queryByAltText('Cover photo')).not.toBeInTheDocument();
    expect(
      screen.getByText(`Filled in from blog.example. ${note} Check everything before you save.`)
    ).toHaveAttribute('role', 'status');
  });
});
