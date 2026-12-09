import { z } from 'zod';

export const DISPLAY_NAME_MAX = 40;

/**
 * The name family members see instead of your email: trimmed, inner runs of
 * whitespace collapsed, 1–40 characters, no control characters.
 */
export const displayNameSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(1, 'Enter a name')
      .max(DISPLAY_NAME_MAX, `Keep it under ${DISPLAY_NAME_MAX} characters`)
      .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), 'Use letters, numbers and spaces')
  );
