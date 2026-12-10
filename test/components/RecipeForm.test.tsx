// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { EMPTY_DRAFT, RecipeForm, type RecipeDraft } from '@/components/recipes/RecipeForm';
import { moveLine } from '@/components/recipes/LineList';
import { IngredientChecklist } from '@/components/recipes/IngredientChecklist';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

function setup(initial: RecipeDraft = EMPTY_DRAFT) {
  const onSave = vi.fn(
    async (_draft: RecipeDraft) =>
      undefined as void | { error: string; fieldErrors?: Record<string, string> }
  );
  render(
    <ToastProvider>
      <RecipeForm
        initial={initial}
        onSave={onSave}
        cancelHref="/cookbooks/c1"
        submitLabel="Save recipe"
      />
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/cookbooks">Home</a>
      <a href="https://example.com/x">Elsewhere</a>
      <a href="#top">Jump</a>
    </ToastProvider>
  );
  return { onSave, user: userEvent.setup() };
}

describe('RecipeForm', () => {
  it('saves what was typed, dropping blank rows', async () => {
    const { onSave, user } = setup();
    await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'Pancakes');
    await user.type(screen.getByRole('textbox', { name: 'Ingredient 1' }), 'flour');
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));

    const saved = onSave.mock.calls[0][0];
    expect(saved.title).toBe('Pancakes');
    expect(saved.ingredients).toHaveLength(1);
    expect(saved.steps).toEqual([]);
  });

  it('spreads a multi-line paste into an ingredient over several lines', () => {
    setup();
    fireEvent.paste(screen.getByRole('textbox', { name: 'Ingredient 1' }), {
      clipboardData: { getData: () => '200 g flour\n2 eggs, beaten\nFor the top:\nsugar' },
    });
    expect(screen.getByRole('textbox', { name: 'Ingredient 1' })).toHaveValue('flour');
    expect(screen.getByRole('textbox', { name: 'Unit, ingredient 1' })).toHaveValue('g');
    expect(screen.getByRole('textbox', { name: 'Note, ingredient 2' })).toHaveValue('beaten');
    expect(screen.getByRole('textbox', { name: 'Section title, line 3' })).toHaveValue(
      'For the top'
    );
    expect(screen.getByRole('textbox', { name: 'Ingredient 4' })).toHaveValue('sugar');
  });

  it('adds pasted steps from the paste dialog', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Paste steps' }));
    const dialog = screen.getByRole('dialog', { name: 'Paste steps' });
    await user.type(within(dialog).getByRole('textbox'), '1. Mix.{enter}2. Fry.');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Mix.');
    expect(screen.getByRole('textbox', { name: 'Step 2' })).toHaveValue('Fry.');
  });

  it('shows the errors it gets back and focuses the summary', async () => {
    const { onSave, user } = setup();
    onSave.mockResolvedValueOnce({
      error: 'Some fields need a look.',
      fieldErrors: { title: 'Give the recipe a name' },
    });
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Some fields need a look.');
    expect(screen.getByRole('textbox', { name: 'Recipe name' })).toHaveAccessibleDescription(
      'Give the recipe a name'
    );
  });

  it('asks before discarding changes, and leaves directly when nothing changed', async () => {
    const { user } = setup();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/cookbooks/c1');
    await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'X');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('dialog', { name: 'Discard your changes?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(push).toHaveBeenCalledWith('/cookbooks/c1');
  });

  describe('leaving through a link or the back button', () => {
    it('lets a clean form go', async () => {
      const { user } = setup();
      const click = vi.fn((e: MouseEvent) => e.preventDefault());
      document.addEventListener('click', click);
      await user.click(screen.getByRole('link', { name: 'Home' }));
      document.removeEventListener('click', click);
      expect(screen.queryByRole('dialog', { name: 'Discard your changes?' })).toBeNull();
      expect(click).toHaveBeenCalled();
    });

    it('holds an in-app link while dirty, and goes on Discard', async () => {
      const { user } = setup();
      await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'X');
      await user.click(screen.getByRole('link', { name: 'Home' }));
      expect(screen.getByRole('dialog', { name: 'Discard your changes?' })).toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Discard' }));
      expect(push).toHaveBeenCalledWith('/cookbooks');
    });

    it('stays put on Keep editing', async () => {
      const { user } = setup();
      await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'X');
      await user.click(screen.getByRole('link', { name: 'Home' }));
      await user.click(screen.getByRole('button', { name: 'Keep editing' }));
      expect(push).not.toHaveBeenCalled();
      expect(screen.getByRole('textbox', { name: 'Recipe name' })).toHaveValue('X');
    });

    it('ignores external links, in-page jumps and modified clicks', async () => {
      const { user } = setup();
      await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'X');
      const swallow = (e: MouseEvent) => e.preventDefault();
      document.addEventListener('click', swallow);
      await user.click(screen.getByRole('link', { name: 'Elsewhere' }));
      await user.click(screen.getByRole('link', { name: 'Jump' }));
      await user.keyboard('{Control>}');
      await user.click(screen.getByRole('link', { name: 'Home' }));
      await user.keyboard('{/Control}');
      document.removeEventListener('click', swallow);
      expect(screen.queryByRole('dialog', { name: 'Discard your changes?' })).toBeNull();
    });

    it('asks on the back button while dirty', async () => {
      const { user } = setup();
      await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'X');
      fireEvent(window, new PopStateEvent('popstate'));
      expect(
        await screen.findByRole('dialog', { name: 'Discard your changes?' })
      ).toBeInTheDocument();
    });

    it('pushes a fresh history step when edits start again after a clean back press', async () => {
      // regression: the sentinel step was only pushed once, so a back press while clean used it
      // up and the next edit's back press left unguarded
      const { user } = setup();
      const push = vi.spyOn(window.history, 'pushState');
      const name = screen.getByRole('textbox', { name: 'Recipe name' });
      await user.type(name, 'X');
      expect(push).toHaveBeenCalledTimes(1);
      await user.clear(name);
      fireEvent(window, new PopStateEvent('popstate'));
      await user.type(name, 'Y');
      expect(push).toHaveBeenCalledTimes(2);
      push.mockRestore();
    });

    it('does not ask when saving', async () => {
      const { user, onSave } = setup();
      onSave.mockImplementation(async () => {
        await user.click(screen.getByRole('link', { name: 'Home' }));
      });
      await user.type(screen.getByRole('textbox', { name: 'Recipe name' }), 'X');
      await user.click(screen.getByRole('button', { name: 'Save recipe' }));
      expect(screen.queryByRole('dialog', { name: 'Discard your changes?' })).toBeNull();
    });
  });

  it('reorders with the keyboard on the handle, and from the row menu', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Add step' }));
    await user.type(screen.getByRole('textbox', { name: 'Step 1' }), 'first');
    await user.type(screen.getByRole('textbox', { name: 'Step 2' }), 'second');

    screen.getByRole('button', { name: 'Reorder Step at line 2' }).focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('second');
    expect(screen.getByText(/moved to position 1 of 2/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Step at line 1 actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move down' }));
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('first');

    await user.click(screen.getByRole('button', { name: 'Step at line 2 actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(screen.queryByRole('textbox', { name: 'Step 2' })).not.toBeInTheDocument();
  });
});

describe('moveLine', () => {
  it('moves within bounds and ignores the rest', () => {
    expect(moveLine(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveLine(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
});

describe('IngredientChecklist', () => {
  it('ticks ingredients off on screen', async () => {
    render(
      <IngredientChecklist
        lines={[
          { kind: 'section', id: 's', title: 'Dough' },
          { kind: 'item', id: 'a', quantity: '200', unit: 'g', name: 'flour', note: 'sifted' },
        ]}
      />
    );
    const box = screen.getByRole('checkbox', { name: /200 g\s*flour\s*,\s*sifted/ });
    await userEvent.click(box);
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(box).not.toBeChecked();
    expect(screen.getByText('Dough')).toBeInTheDocument();
  });
});
