import { z } from 'zod';

export const COOKBOOK_NAME_MAX = 60;
export const DEFAULT_COOKBOOK_NAME = 'My cookbook';

/** A cookbook's name: trimmed, inner whitespace collapsed, 1–60 characters. */
export const cookbookNameSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(1, 'Give it a name')
      .max(COOKBOOK_NAME_MAX, `Keep it under ${COOKBOOK_NAME_MAX} characters`)
      .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), 'Use letters, numbers and spaces')
  );

/**
 * Typing the name to confirm a delete: compared without case or surrounding
 * spaces, so "my cookbook " confirms "My cookbook" but "My cookboo" doesn't.
 */
export function confirmsName(typed: string, name: string): boolean {
  const normalise = (value: string) => value.replace(/\s+/g, ' ').trim().toLocaleLowerCase();
  return normalise(typed) === normalise(name);
}
