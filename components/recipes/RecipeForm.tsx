'use client';

import { ClipboardPaste, Heading2, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { useEffect, useMemo, useRef, useState, useTransition, type ClipboardEvent } from 'react';
import { Button, buttonClassName } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input, Textarea } from '@/components/ui/Input';
import { parseIngredientBlock, parseStepBlock } from '@/lib/recipes/parseIngredients';
import { LIMITS, type FieldErrors, type IngredientLine, type StepLine } from '@/lib/recipes/types';
import { IngredientField } from './IngredientField';
import { LineList } from './LineList';
import { useLeaveGuard } from './useLeaveGuard';
import { PhotosEditor, releaseUpload } from './PhotosEditor';
import { TagInput } from './TagInput';
import type { PhotoView } from '@/lib/photos/data';
import { useT } from '@/lib/i18n/client';

/** The form's own state: numbers as typed, lines as edited. */
export interface RecipeDraft {
  title: string;
  description: string;
  servings: string;
  prepMinutes: string;
  cookMinutes: string;
  ingredients: IngredientLine[];
  steps: StepLine[];
  notes: string;
  sourceUrl: string;
  tags: string[];
  photos: PhotoView[];
}

export const EMPTY_DRAFT: RecipeDraft = {
  title: '',
  description: '',
  servings: '',
  prepMinutes: '',
  cookMinutes: '',
  ingredients: [],
  steps: [],
  notes: '',
  sourceUrl: '',
  tags: [],
  photos: [],
};

const newId = () => crypto.randomUUID();
const blankIngredient = (): IngredientLine => ({
  kind: 'item',
  id: newId(),
  quantity: '',
  unit: '',
  name: '',
  note: '',
});
const blankStep = (): StepLine => ({ kind: 'step', id: newId(), text: '' });

interface RecipeFormProps {
  initial: RecipeDraft;
  /** Saves and navigates away on success; answers errors otherwise. */
  onSave: (draft: RecipeDraft) => Promise<{ error: string; fieldErrors?: FieldErrors } | void>;
  cancelHref: string;
  submitLabel: string;
  /** Tags already used in the cookbook, suggested while typing. */
  tagSuggestions?: string[];
  /** `initial` isn't saved anywhere yet (an import): leaving asks first from the start. */
  startDirty?: boolean;
  /**
   * Unsaved uploads in this form (removing one or discarding the draft hands
   * it back). A caller passes its own set to seed it (an import's photo) and to
   * hand them all back itself when it replaces the form.
   */
  fresh?: Set<string>;
}

export function RecipeForm({
  initial,
  onSave,
  cancelHref,
  submitLabel,
  tagSuggestions = [],
  startDirty = false,
  fresh: freshFromCaller,
}: RecipeFormProps) {
  const t = useT();
  const [draft, setDraft] = useState<RecipeDraft>(() => ({
    ...initial,
    ingredients: initial.ingredients.length
      ? initial.ingredients
      : [blankIngredient(), blankIngredient(), blankIngredient()],
    steps: initial.steps.length ? initial.steps : [blankStep()],
  }));
  const [startingPoint] = useState(() => JSON.stringify(draft));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Ingredient lines whose quantity / unit / name / note are shown as separate fields.
  const [editingParts, setEditingParts] = useState<Set<string>>(new Set());
  const [pasteTarget, setPasteTarget] = useState<'ingredients' | 'steps' | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // Photos uploaded in this form and not saved yet: handed back if let go.
  const [fresh] = useState(() => freshFromCaller ?? new Set<string>());
  const saving = useRef(false);

  const dirty = useMemo(
    () => startDirty || JSON.stringify(draft) !== startingPoint,
    [draft, startingPoint, startDirty]
  );

  // In-app links and the back button ask first too (a save is exempt through `saving`).
  const guard = useLeaveGuard(dirty, saving);

  // Leaving the page (reload, close, typed URL) with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!saving.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = <K extends keyof RecipeDraft>(key: K, value: RecipeDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const updateIngredient = (index: number, patch: Partial<IngredientLine>) =>
    set(
      'ingredients',
      draft.ingredients.map((line, i) =>
        i === index ? ({ ...line, ...patch } as IngredientLine) : line
      )
    );
  const updateStep = (index: number, patch: Partial<StepLine>) =>
    set(
      'steps',
      draft.steps.map((line, i) => (i === index ? ({ ...line, ...patch } as StepLine) : line))
    );

  const toggleParts = (id: string, on: boolean) =>
    setEditingParts((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  /** Moves the cursor into a line's field once React has drawn it. */
  const focusLine = (id: string | undefined) => {
    if (!id) return;
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-line-id="${id}"]`)?.focus()
    );
  };

  /** Enter in a line adds the next one right below it. */
  const addAfter = <T extends { id: string }>(
    lines: T[],
    index: number,
    blank: () => T,
    commit: (lines: T[]) => void
  ) => {
    const line = blank();
    commit([...lines.slice(0, index + 1), line, ...lines.slice(index + 1)]);
    focusLine(line.id);
  };

  /** Backspace in an empty line removes it and lands on the line before (or after). */
  const removeEmpty = <T extends { id: string }>(
    lines: T[],
    index: number,
    commit: (lines: T[]) => void
  ) => {
    if (lines.length <= 1) return;
    commit(lines.filter((_, i) => i !== index));
    focusLine((lines[index - 1] ?? lines[index + 1]).id);
  };

  /** Pasting several lines into one ingredient field spreads them over new lines. */
  const pasteIntoIngredient = (index: number) => (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text');
    if (!text.includes('\n')) return;
    event.preventDefault();
    const parsed = parseIngredientBlock(text, newId);
    const current = draft.ingredients[index];
    const replaceCurrent =
      current.kind === 'item' && !current.name && !current.quantity && !current.unit;
    const next = [...draft.ingredients];
    next.splice(index, replaceCurrent ? 1 : 0, ...parsed);
    set('ingredients', next);
  };

  const addPasted = (text: string) => {
    if (pasteTarget === 'ingredients') {
      const parsed = parseIngredientBlock(text, newId);
      set('ingredients', [
        ...draft.ingredients.filter((l) => l.kind === 'section' || l.name || l.quantity),
        ...parsed,
      ]);
    } else if (pasteTarget === 'steps') {
      const parsed = parseStepBlock(text, newId);
      set('steps', [
        ...draft.steps.filter((l) => l.kind === 'section' || l.text.trim()),
        ...parsed,
      ]);
    }
    setPasteTarget(null);
  };

  const submit = () => {
    setFormError(null);
    setErrors({});
    saving.current = true;
    startTransition(async () => {
      // Blank rows the person never filled in aren't errors: drop them.
      const result = await onSave({
        ...draft,
        ingredients: draft.ingredients.filter(
          (l) =>
            l.kind === 'section' ||
            l.name.trim() ||
            l.quantity?.trim() ||
            l.unit?.trim() ||
            l.note?.trim()
        ),
        steps: draft.steps.filter((l) => l.kind === 'section' || l.text.trim()),
      });
      saving.current = false;
      if (result) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        requestAnimationFrame(() => errorRef.current?.focus());
      }
    });
  };

  // Steps are numbered within the list, sections not counted.
  const stepNumbers = draft.steps.reduce<number[]>((numbers, line, i) => {
    numbers[i] = (i === 0 ? 0 : numbers[i - 1]) + (line.kind === 'step' ? 1 : 0);
    return numbers;
  }, []);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="space-y-10"
    >
      {formError && (
        <p
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          {formError}
        </p>
      )}

      <section className="space-y-4">
        <Field label={t('form.name')} error={errors.title}>
          <Input
            value={draft.title}
            onChange={(e) => set('title', e.target.value)}
            maxLength={LIMITS.title}
            placeholder={t('form.namePlaceholder')}
            autoFocus={!initial.title}
            className="font-serif text-lg sm:text-lg"
          />
        </Field>
        <Field label={t('form.description')} help={t('form.descriptionHelp')}>
          <Textarea
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
            maxLength={LIMITS.description}
            rows={2}
          />
        </Field>
        {/* Subgrid rows: a label that wraps (Russian at 390) pushes all three inputs down together. */}
        <div className="grid grid-cols-3 gap-x-3 [&>div]:row-span-3 [&>div]:grid [&>div]:grid-rows-subgrid">
          <Field label={t('form.servings')} error={errors.servings}>
            <Input
              value={draft.servings}
              onChange={(e) => set('servings', e.target.value)}
              inputMode="numeric"
              placeholder="4"
            />
          </Field>
          <Field label={t('form.prep')} error={errors.prepMinutes}>
            <Input
              value={draft.prepMinutes}
              onChange={(e) => set('prepMinutes', e.target.value)}
              inputMode="numeric"
              placeholder="15"
            />
          </Field>
          <Field label={t('form.cook')} error={errors.cookMinutes}>
            <Input
              value={draft.cookMinutes}
              onChange={(e) => set('cookMinutes', e.target.value)}
              inputMode="numeric"
              placeholder="45"
            />
          </Field>
        </div>
      </section>

      <PhotosEditor
        value={draft.photos}
        onChange={(photos) => set('photos', photos)}
        fresh={fresh}
        onUploaded={(id) => fresh.add(id)}
      />

      <section aria-labelledby="ingredients-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ingredients-heading" className="text-xl">
            {t('recipe.ingredients')}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            icon={ClipboardPaste}
            onClick={() => setPasteTarget('ingredients')}
          >
            {t('form.pasteList')}
          </Button>
        </div>
        <LineList
          lines={draft.ingredients}
          onChange={(lines) => set('ingredients', lines)}
          describe={(line, i) =>
            line.kind === 'section'
              ? t('form.sectionNamed', { title: line.title || t('form.untitled') })
              : t('form.ingredientN', { n: i + 1 })
          }
          extraEntries={(line) =>
            line.kind === 'item' && !editingParts.has(line.id)
              ? [
                  {
                    kind: 'item',
                    label: t('form.editParts'),
                    icon: Pencil,
                    onSelect: () => toggleParts(line.id, true),
                  },
                  { kind: 'separator' },
                ]
              : []
          }
          renderLine={(line, i) =>
            line.kind === 'section' ? (
              <SectionInput
                id={line.id}
                value={line.title}
                label={t('form.sectionTitleLine', { n: i + 1 })}
                error={errors[`ingredients.${i}.title`]}
                onChange={(title) => updateIngredient(i, { title })}
              />
            ) : editingParts.has(line.id) ? (
              <div className="space-y-2">
                <div className="grid grid-cols-[4.5rem_5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[4.5rem_5.5rem_minmax(0,1fr)_minmax(0,0.8fr)]">
                  <Input
                    aria-label={t('form.quantityN', { n: i + 1 })}
                    value={line.quantity ?? ''}
                    onChange={(e) => updateIngredient(i, { quantity: e.target.value })}
                  />
                  <Input
                    aria-label={t('form.unitN', { n: i + 1 })}
                    value={line.unit ?? ''}
                    onChange={(e) => updateIngredient(i, { unit: e.target.value })}
                  />
                  <Input
                    data-line-id={line.id}
                    aria-label={t('form.ingredientN', { n: i + 1 })}
                    aria-invalid={errors[`ingredients.${i}.name`] ? true : undefined}
                    value={line.name}
                    onChange={(e) => updateIngredient(i, { name: e.target.value })}
                    className={errors[`ingredients.${i}.name`] ? 'border-danger' : undefined}
                  />
                  <Input
                    aria-label={t('form.noteN', { n: i + 1 })}
                    placeholder={t('form.notePlaceholder')}
                    value={line.note ?? ''}
                    onChange={(e) => updateIngredient(i, { note: e.target.value })}
                    className="col-span-3 sm:col-span-1"
                  />
                </div>
                <Button variant="ghost" size="sm" onClick={() => toggleParts(line.id, false)}>
                  {t('form.doneParts')}
                </Button>
              </div>
            ) : (
              <IngredientField
                line={line}
                index={i}
                error={errors[`ingredients.${i}.name`]}
                onChange={(patch) => updateIngredient(i, patch)}
                onPaste={pasteIntoIngredient(i)}
                onEnter={() =>
                  addAfter(draft.ingredients, i, blankIngredient, (l) => set('ingredients', l))
                }
                onBackspaceEmpty={() =>
                  removeEmpty(draft.ingredients, i, (l) => set('ingredients', l))
                }
              />
            )
          }
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={Plus}
            onClick={() => set('ingredients', [...draft.ingredients, blankIngredient()])}
          >
            {t('form.addIngredient')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={Heading2}
            onClick={() =>
              set('ingredients', [
                ...draft.ingredients,
                { kind: 'section', id: newId(), title: '' },
              ])
            }
          >
            {t('form.addSection')}
          </Button>
        </div>
      </section>

      <section aria-labelledby="steps-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="steps-heading" className="text-xl">
            {t('form.steps')}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            icon={ClipboardPaste}
            onClick={() => setPasteTarget('steps')}
          >
            {t('form.pasteSteps')}
          </Button>
        </div>
        <LineList
          lines={draft.steps}
          onChange={(lines) => set('steps', lines)}
          describe={(line, i) =>
            line.kind === 'section'
              ? t('form.sectionNamed', { title: line.title || t('form.untitled') })
              : t('form.stepAtLine', { n: i + 1 })
          }
          renderLine={(line, i) => {
            if (line.kind === 'section') {
              return (
                <SectionInput
                  id={line.id}
                  value={line.title}
                  label={t('form.sectionTitleLine', { n: i + 1 })}
                  error={errors[`steps.${i}.title`]}
                  onChange={(title) => updateStep(i, { title })}
                />
              );
            }
            const stepNumber = stepNumbers[i];
            return (
              <div className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-2 w-6 shrink-0 text-right font-serif text-lg font-semibold text-accent"
                >
                  {stepNumber}
                </span>
                <Textarea
                  data-line-id={line.id}
                  aria-label={t('form.stepN', { n: stepNumber })}
                  value={line.text}
                  onChange={(e) => updateStep(i, { text: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    // Enter starts the next step (Shift+Enter breaks a line inside this one).
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (line.text.trim())
                        addAfter(draft.steps, i, blankStep, (l) => set('steps', l));
                    } else if (e.key === 'Backspace' && line.text === '') {
                      e.preventDefault();
                      removeEmpty(draft.steps, i, (l) => set('steps', l));
                    }
                  }}
                  maxLength={LIMITS.stepText}
                  rows={1}
                  enterKeyHint="next"
                  placeholder={stepNumber === 1 ? t('form.stepPlaceholder') : undefined}
                  className={errors[`steps.${i}.text`] ? 'min-h-11 border-danger' : 'min-h-11'}
                />
              </div>
            );
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={Plus}
            onClick={() => set('steps', [...draft.steps, blankStep()])}
          >
            {t('form.addStep')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={Heading2}
            onClick={() =>
              set('steps', [...draft.steps, { kind: 'section', id: newId(), title: '' }])
            }
          >
            {t('form.addSection')}
          </Button>
        </div>
      </section>

      <section className="space-y-4">
        <Field label={t('form.notes')} help={t('form.notesHelp')}>
          <Textarea
            value={draft.notes}
            onChange={(e) => set('notes', e.target.value)}
            maxLength={LIMITS.notes}
            rows={3}
          />
        </Field>
        <TagInput
          value={draft.tags}
          onChange={(tags) => set('tags', tags)}
          suggestions={tagSuggestions}
          error={errors.tags ?? Object.entries(errors).find(([k]) => k.startsWith('tags.'))?.[1]}
        />
        <Field label={t('form.source')} help={t('form.sourceHelp')} error={errors.sourceUrl}>
          <Input
            value={draft.sourceUrl}
            onChange={(e) => set('sourceUrl', e.target.value)}
            type="url"
            inputMode="url"
            placeholder="https://"
          />
        </Field>
      </section>

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-3 border-t border-line bg-paper/90 px-4 py-3 backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border sm:px-4">
        {dirty ? (
          <Button variant="ghost" onClick={() => guard.request(cancelHref)} disabled={pending}>
            {t('common.cancel')}
          </Button>
        ) : (
          <Link href={cancelHref as Route} className={buttonClassName({ variant: 'ghost' })}>
            {t('common.cancel')}
          </Link>
        )}
        <Button type="submit" pending={pending}>
          {pending ? t('common.saving') : submitLabel}
        </Button>
      </div>

      <PasteDialog target={pasteTarget} onClose={() => setPasteTarget(null)} onAdd={addPasted} />
      <Dialog
        open={guard.target !== null}
        onClose={guard.stay}
        title={t('form.discardTitle')}
        description={t('form.discardBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="md" onClick={guard.stay} autoFocus>
              {t('form.keepEditing')}
            </Button>
            <Button
              variant="danger"
              size="md"
              onClick={() => {
                fresh.forEach(releaseUpload);
                guard.leave();
              }}
            >
              {t('form.discard')}
            </Button>
          </>
        }
      />
    </form>
  );
}

function SectionInput({
  id,
  value,
  label,
  error,
  onChange,
}: {
  id: string;
  value: string;
  label: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  return (
    <Input
      data-line-id={id}
      aria-label={label}
      aria-invalid={error ? true : undefined}
      placeholder={t('form.sectionPlaceholder')}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      maxLength={80}
      className={`font-serif font-semibold ${error ? 'border-danger' : ''}`}
    />
  );
}

function PasteDialog({
  target,
  onClose,
  onAdd,
}: {
  target: 'ingredients' | 'steps' | null;
  onClose: () => void;
  onAdd: (text: string) => void;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const close = () => {
    setText('');
    onClose();
  };
  return (
    <Dialog
      open={target !== null}
      onClose={close}
      title={target === 'steps' ? t('form.pasteSteps') : t('form.pasteIngredientsTitle')}
      description={target === 'steps' ? t('form.pasteStepsHelp') : t('form.pasteIngredientsHelp')}
      footer={
        <>
          <Button variant="ghost" size="md" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            size="md"
            disabled={!text.trim()}
            onClick={() => {
              onAdd(text);
              setText('');
            }}
          >
            {t('form.add')}
          </Button>
        </>
      }
    >
      {target && (
        <Field label={target === 'steps' ? t('form.steps') : t('recipe.ingredients')} hideLabel>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            autoFocus
            className="min-h-48"
          />
        </Field>
      )}
    </Dialog>
  );
}
