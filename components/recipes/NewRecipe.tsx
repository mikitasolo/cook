'use client';

import { Globe } from 'lucide-react';
import { useState, useTransition } from 'react';
import type { ImportRecipeResult } from '@/app/(app)/recipes/importActions';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import type { PhotoView } from '@/lib/photos/data';
import type { FieldErrors } from '@/lib/recipes/types';
import { releaseUpload } from './PhotosEditor';
import { EMPTY_DRAFT, RecipeForm, type RecipeDraft } from './RecipeForm';

interface NewRecipeProps {
  /** Reads a recipe from a web page on the server; saves nothing. */
  importRecipe: (url: string) => Promise<ImportRecipeResult>;
  onSave: (draft: RecipeDraft) => Promise<{ error: string; fieldErrors?: FieldErrors } | void>;
  cancelHref: string;
  tagSuggestions: string[];
}

/**
 * The new-recipe form with "Import from a web page" above it. An import fills
 * the form (replacing what's in it) for the person to check and save as usual.
 */
export function NewRecipe({ importRecipe, onSave, cancelHref, tagSuggestions }: NewRecipeProps) {
  const [initial, setInitial] = useState<RecipeDraft>(EMPTY_DRAFT);
  // A new key remounts the form with the imported draft as its starting point.
  const [formKey, setFormKey] = useState(0);
  // The form's unsaved uploads: an import's photo, and any added since.
  const [fresh, setFresh] = useState(() => new Set<string>());

  return (
    <div className="space-y-10">
      <ImportFromWeb
        importRecipe={importRecipe}
        onImported={(recipe, photo) => {
          // Another import replaces the form: its unsaved uploads go back (a
          // no-op for one already removed).
          fresh.forEach(releaseUpload);
          setFresh(new Set(photo ? [photo.id] : []));
          setInitial({ ...EMPTY_DRAFT, ...recipe, photos: photo ? [photo] : [] });
          setFormKey((key) => key + 1);
        }}
      />
      <RecipeForm
        key={formKey}
        initial={initial}
        onSave={onSave}
        cancelHref={cancelHref}
        submitLabel="Save recipe"
        tagSuggestions={tagSuggestions}
        startDirty={formKey > 0}
        fresh={fresh}
      />
    </div>
  );
}

export function ImportFromWeb({
  importRecipe,
  onImported,
}: {
  importRecipe: NewRecipeProps['importRecipe'];
  onImported: (
    recipe: Extract<ImportRecipeResult, { ok: true }>['recipe'],
    photo: PhotoView | null
  ) => void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!url.trim()) {
          setError('Paste a web address starting with https://');
          return;
        }
        setError(null);
        setImported(null);
        startTransition(async () => {
          let result: ImportRecipeResult;
          try {
            result = await importRecipe(url.trim());
          } catch {
            result = { ok: false, error: 'Couldn’t import that page. Try again in a moment.' };
          }
          if (result.ok) {
            onImported(result.recipe, result.photo ?? null);
            setImported(
              `Filled in from ${result.host}.` +
                (result.shortened ? ' Some long parts were shortened to fit.' : '') +
                (result.photoNote ? ` ${result.photoNote}` : '') +
                ' Check everything before you save.'
            );
            setUrl('');
          } else {
            setError(result.error);
          }
        });
      }}
      className="rounded-lg border border-line bg-surface p-4 sm:p-5"
    >
      <Field
        label="Import from a web page"
        help="Paste a link to a recipe. It fills in the form below, replacing what’s there, for you to check before saving."
        error={error}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className="min-w-0 sm:flex-1"
          />
          <Button type="submit" variant="secondary" icon={Globe} pending={pending}>
            {pending ? 'Importing…' : 'Import'}
          </Button>
        </div>
      </Field>
      <p role="status" className="mt-2 text-sm text-muted empty:hidden">
        {imported}
      </p>
    </form>
  );
}
