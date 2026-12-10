import { z } from 'zod';
import { normalizeTag, TAG_LENGTH_MAX, TAG_MAX } from './search';

/** Limits that keep a recipe a recipe (and a row a reasonable size). */
export const LIMITS = {
  title: 120,
  description: 500,
  notes: 5000,
  ingredientLines: 120,
  stepLines: 80,
  stepText: 2000,
  lineText: 200,
  url: 2000,
  servings: 99,
  minutes: 60 * 48,
} as const;

const lineId = z.string().min(1).max(40);
const text = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max));
const optionalText = (max: number) => text(max).transform((value) => (value === '' ? null : value));

export const ingredientLineSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('item'),
    id: lineId,
    /** Kept as typed ("1½", "2–3", "0.5") so nothing is lost; scaling parses it. */
    quantity: optionalText(20).nullable(),
    unit: optionalText(30).nullable(),
    name: text(LIMITS.lineText).pipe(z.string().min(1, 'Every ingredient needs a name')),
    note: optionalText(LIMITS.lineText).nullable(),
  }),
  z.object({
    kind: z.literal('section'),
    id: lineId,
    title: text(80).pipe(z.string().min(1, 'Give the section a title')),
  }),
]);

export const stepLineSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('step'),
    id: lineId,
    // Steps keep their line breaks; only the ends are trimmed.
    text: z
      .string()
      .transform((value) => value.trim())
      .pipe(z.string().min(1, 'A step can’t be empty').max(LIMITS.stepText)),
  }),
  z.object({
    kind: z.literal('section'),
    id: lineId,
    title: text(80).pipe(z.string().min(1, 'Give the section a title')),
  }),
]);

export type IngredientLine = z.output<typeof ingredientLineSchema>;
export type IngredientItem = Extract<IngredientLine, { kind: 'item' }>;
export type StepLine = z.output<typeof stepLineSchema>;

const wholeNumber = (max: number) =>
  z
    .union([z.number(), z.string()])
    .transform((value) => (typeof value === 'string' ? value.trim() : value))
    .transform((value) => (value === '' ? null : Number(value)))
    .pipe(
      z
        .number()
        .int('Use a whole number')
        .min(0, 'Use a whole number')
        .max(max, `At most ${max}`)
        .nullable()
    );

const sourceUrl = z
  .string()
  .trim()
  .max(LIMITS.url)
  .transform((value) => (value === '' ? null : value))
  .pipe(
    z
      .string()
      .refine((value) => {
        try {
          return ['http:', 'https:'].includes(new URL(value).protocol);
        } catch {
          return false;
        }
      }, 'Paste a web address starting with https://')
      .nullable()
  );

/** Everything a person fills in on the recipe form, validated and normalised. */
export const recipeInputSchema = z.object({
  title: text(LIMITS.title).pipe(z.string().min(1, 'Give the recipe a name')),
  description: optionalText(LIMITS.description),
  servings: wholeNumber(LIMITS.servings).refine((n) => n !== 0, 'At least 1'),
  prepMinutes: wholeNumber(LIMITS.minutes),
  cookMinutes: wholeNumber(LIMITS.minutes),
  ingredients: z
    .array(ingredientLineSchema)
    .max(LIMITS.ingredientLines, `At most ${LIMITS.ingredientLines} lines`),
  steps: z.array(stepLineSchema).max(LIMITS.stepLines, `At most ${LIMITS.stepLines} steps`),
  notes: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(LIMITS.notes))
    .transform((value) => (value === '' ? null : value)),
  sourceUrl,
  /** Photo ids in order (the first is the cover), attached by setRecipePhotos. */
  photos: z
    .array(z.object({ id: z.string().min(1).max(40) }))
    .max(11, 'At most 11 photos')
    .default([])
    .transform((list) => list.map((photo) => photo.id)),
  /** Free tags: normalised, duplicates dropped, at most 10 of up to 30 characters. */
  tags: z
    .array(z.string())
    .default([])
    .transform((tags) => [...new Set(tags.map(normalizeTag).filter(Boolean))])
    .pipe(
      z
        .array(z.string().max(TAG_LENGTH_MAX, `Keep tags under ${TAG_LENGTH_MAX} characters`))
        .max(TAG_MAX, `At most ${TAG_MAX} tags`)
    ),
});

export type RecipeInput = z.input<typeof recipeInputSchema>;
export type RecipeData = z.output<typeof recipeInputSchema>;

/** Field path → message, for showing errors beside the right control. */
export type FieldErrors = Record<string, string>;

/** Per-field messages; `localize` puts each in the reader's language (`t.text`). */
export function fieldErrors(
  error: z.ZodError,
  localize: (message: string) => string = (message) => message
): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.');
    errors[key] ??= localize(issue.message);
  }
  return errors;
}
