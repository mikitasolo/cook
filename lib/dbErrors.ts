/** The Postgres error code, looking through Drizzle's wrapping (`DrizzleQueryError.cause`). */
function hasCode(error: unknown, codes: string[]): boolean {
  for (let e = error, depth = 0; e && typeof e === 'object' && depth < 4; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && codes.includes(code)) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * True for a Postgres foreign-key violation (23503), whether the driver's error
 * comes bare or wrapped by Drizzle (`DrizzleQueryError.cause`). A write that
 * lost a race with a delete of the row it points at.
 */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasCode(error, ['23503']);
}

/**
 * True for a deadlock (40P01) or a serialization failure (40001), bare or
 * wrapped: the transaction lost a lock race and can simply run again.
 */
export function isLockConflict(error: unknown): boolean {
  return hasCode(error, ['40P01', '40001']);
}
