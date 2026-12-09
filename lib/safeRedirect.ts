/**
 * Where to send someone after signing in, taken from a query parameter: only a
 * path on this site, never another origin (`//evil.example`, `/\evil.example`,
 * `https://…`), so the sign-in flow can't be used as an open redirect.
 */
export function safeNextPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  // Control characters (tabs, newlines) are dropped by URL parsers and can turn
  // "/\t/evil.example" into "//evil.example".
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const url = new URL(value, 'http://cook.local');
    if (url.origin !== 'http://cook.local') return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
