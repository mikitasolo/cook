/**
 * Where to send someone after signing in, taken from a query parameter: only a
 * path on this site, never another origin (`//evil.example`, `/\evil.example`,
 * `https://evil.example`), so the sign-in flow can't be used as an open
 * redirect.
 *
 * Auth.js hands over absolute URLs (`callbackUrl=https://cook.example/join`):
 * pass `ownOrigin` and an absolute URL on exactly that origin becomes its path.
 */
export function safeNextPath(value: unknown, fallback = '/', ownOrigin?: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return fallback;
  // Control characters (tabs, newlines) are dropped by URL parsers and can turn
  // "/\t/evil.example" into "//evil.example".
  if (/[\u0000-\u001f\u007f]/.test(value) || value.includes('\\')) return fallback;

  if (ownOrigin && /^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      return url.origin === new URL(ownOrigin).origin
        ? `${url.pathname}${url.search}${url.hash}`
        : fallback;
    } catch {
      return fallback;
    }
  }

  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  try {
    const url = new URL(value, 'http://cook.local');
    if (url.origin !== 'http://cook.local') return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
