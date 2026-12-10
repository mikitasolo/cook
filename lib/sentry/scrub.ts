import type { Breadcrumb, Event } from '@sentry/nextjs';

/**
 * The privacy filter every Sentry event and breadcrumb passes through before it
 * leaves the process (`beforeSend`, `beforeSendTransaction`, `beforeBreadcrumb`
 * in `lib/sentry/config.ts`), in the browser and on the server alike. Pure, so it
 * runs anywhere and is pinned by `test/unit/sentryScrub.test.ts`.
 *
 * The SDK's own `dataCollection` is already set to collect nothing personal; this
 * is the second line, for what reaches an event anyway (an error message, a log
 * line turned breadcrumb, a URL):
 *
 * - **Request**: cookies, headers, body, query string and environment are
 *   dropped; the URL keeps its path only (no query, no fragment, so never an
 *   invite token from `/join#<token>`).
 * - **User**: the id only (no email, name, username or IP).
 * - **Everywhere else** (message, exception values, breadcrumbs, extra,
 *   contexts, tags): every string has email addresses replaced and every URL
 *   cut at its `?` / `#`; a value under a sensitive key (cookie, token, secret,
 *   password, email…) is replaced whole.
 */

export const FILTERED = '[Filtered]';
export const EMAIL_REDACTED = '[email]';

// Deliberately loose: a false positive costs a word in an error message, a miss
// leaks an address.
const EMAIL = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/g;
// An absolute URL, or a path (a `/` not inside a word), followed by its query
// and/or fragment: keep the part before `?` / `#`.
const URL_TAIL = /((?:\b[a-z][a-z\d+.-]*:\/\/|(?<![\w.])\/)[^\s?#"'<>()]*)[?#][^\s"'<>()]*/gi;
const SENSITIVE_KEY =
  /cookie|authori[sz]ation|passw(or)?d|secret|token|session|e-?mail|csrf|api[-_]?key|credential|dsn/i;
const MAX_DEPTH = 12;

/** One string with email addresses and URL queries/fragments removed. */
export function scrubString(value: string): string {
  return value.replace(EMAIL, EMAIL_REDACTED).replace(URL_TAIL, '$1');
}

/**
 * A copy of any JSON-ish value with every string scrubbed and every value under
 * a sensitive key replaced. Cycles and anything deeper than `MAX_DEPTH` become
 * `FILTERED` rather than being sent unchecked.
 */
export function scrubValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH || seen.has(value)) return FILTERED;
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? FILTERED : scrubValue(item, depth + 1, seen);
  }
  return out;
}

/** A URL's path, without query or fragment (and without credentials in it). */
export function pathOnly(url: string): string {
  const cut = url.split(/[?#]/, 1)[0] ?? '';
  return scrubString(cut.replace(/^([a-z][a-z\d+.-]*:\/\/)[^/@]*@/i, '$1'));
}

/**
 * The event as it may leave the process. The SDK's own bookkeeping (ids,
 * timestamps, SDK info, stack frames' file and function names) passes through
 * the same string scrub, which leaves it as it is.
 */
export function scrubEvent<E extends Event>(event: E): E {
  // The SDK's in-process state (scopes, the raw request): never serialised into
  // what is sent, and it holds live objects the SDK still reads, so it's kept as is.
  const { sdkProcessingMetadata, ...rest } = event;
  const scrubbed = scrubValue(rest) as E;
  if (sdkProcessingMetadata) scrubbed.sdkProcessingMetadata = sdkProcessingMetadata;

  if (event.request) {
    const { url, method } = event.request;
    scrubbed.request = {
      ...(url ? { url: pathOnly(url) } : {}),
      ...(method ? { method } : {}),
    };
  }

  if (event.user) {
    const id = event.user.id;
    scrubbed.user = id === undefined || id === null ? {} : { id: String(id) };
  }

  // Stack frames' local variables: collection is off, but never send them.
  for (const exception of scrubbed.exception?.values ?? []) {
    for (const frame of exception.stacktrace?.frames ?? []) delete frame.vars;
  }

  return scrubbed;
}

/** A breadcrumb as it may be kept: the same scrub as an event's strings. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  return scrubValue(breadcrumb) as Breadcrumb;
}
