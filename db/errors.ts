/**
 * True for a Postgres foreign-key violation (23503), whether the driver's error
 * comes bare or wrapped by Drizzle (`DrizzleQueryError.cause`). A write that
 * lost a race with a delete of the row it points at.
 */
export function isForeignKeyViolation(error: unknown): boolean {
  for (let e = error, depth = 0; e && typeof e === 'object' && depth < 4; depth++) {
    if ((e as { code?: unknown }).code === '23503') return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}
