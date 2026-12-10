// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ImportRecipeResult } from '@/app/(app)/recipes/importActions';
import { NewRecipe } from '@/components/recipes/NewRecipe';
import type { RecipeDraft } from '@/components/recipes/RecipeForm';
import { ToastProvider } from '@/components/ui/Toast';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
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

const imported: Extract<ImportRecipeResult, { ok: true }> = {
  ok: true,
  shortened: false,
  host: 'blog.example',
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
    expect(screen.getByDisplayValue('1½')).toBeInTheDocument();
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
