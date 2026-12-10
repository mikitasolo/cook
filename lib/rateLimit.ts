import 'server-only';
import { createHash } from 'node:crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { tEn, type Translate } from '@/lib/i18n/translate';

/**
 * Rate limits on the surfaces worth abusing: the sign-in email (cost, and an
 * inbox to flood), photo uploads (storage and CPU), invite links (joins),
 * browser error reports forwarded to Sentry (its quota), recipe imports
 * (the server fetches a page from the web), and data exports (each reads
 * everything a person owns).
 *
 * Store: Upstash Redis through `@upstash/ratelimit` (HTTP, so no connection pool
 * to keep warm on serverless; sliding-window counters shared by every function
 * instance). `UPSTASH_REDIS_REST_URL` / `_TOKEN`, or the `KV_REST_API_*` names
 * Vercel's Upstash integration sets.
 *
 * - **Not configured** (local dev, tests, E2E): limiting is off and everything
 *   is allowed; a deployment says so once in its log.
 * - **The store fails** (throws, or no answer within `STORE_TIMEOUT_MS`): each
 *   limiter's policy. Sign-in fails **closed** (never let an email flood through
 *   a Redis blip); everything else fails **open** (a blip must not lock family
 *   out of their own cookbook).
 *
 * Privacy: keys are hashed before they reach Redis, so the store never holds an
 * email address or an IP. Log lines name the limiter and its key kind, never a key.
 */

export type KeyKind = 'user' | 'ip' | 'email';
type Policy = 'fail-open' | 'fail-closed';
type Window = Parameters<typeof Ratelimit.slidingWindow>[1];

interface LimiterSpec {
  tokens: number;
  window: Window;
  policy: Policy;
  keyKind: KeyKind;
}

/** Starting points: tune from the `rate_limited` log lines. */
export const LIMITS = {
  // A sign-in link per address: a few retries, not an inbox flood.
  signInEmail: { tokens: 3, window: '15 m', policy: 'fail-closed', keyKind: 'email' },
  // Per IP across addresses: a household shares one IP, so room for several people.
  signInIp: { tokens: 10, window: '15 m', policy: 'fail-closed', keyKind: 'ip' },
  // Photo uploads: each one is decoded and re-encoded (CPU) and stored.
  upload: { tokens: 30, window: '10 m', policy: 'fail-open', keyKind: 'user' },
  // Opening and accepting invite links: reloads and a few links, not a sweep.
  inviteJoin: { tokens: 20, window: '10 m', policy: 'fail-open', keyKind: 'user' },
  // Browser error reports through our Sentry tunnel: a bad page load sends a few,
  // a script sending thousands would spend the Sentry quota.
  errorReport: { tokens: 60, window: '10 m', policy: 'fail-open', keyKind: 'ip' },
  // Importing a recipe from a web page: each one makes the server fetch a page.
  recipeImport: { tokens: 20, window: '10 m', policy: 'fail-open', keyKind: 'user' },
  // Downloading your own data (COOK-22): reads everything you own; a few a day is plenty.
  dataExport: { tokens: 5, window: '1 h', policy: 'fail-open', keyKind: 'user' },
} satisfies Record<string, LimiterSpec>;

export type LimiterName = keyof typeof LIMITS;

/** A key, tagged with what it identifies; build one with `userKey` / `ipKey` / `emailKey`. */
export interface RateLimitKey<K extends KeyKind = KeyKind> {
  kind: K;
  value: string;
}

export function userKey(userId: string): RateLimitKey<'user'> {
  return { kind: 'user', value: userId };
}

/**
 * Keyed on the inbox, not the spelling: `+tags` are dropped everywhere, and
 * Gmail's dots too, so `ann+1@` and `a.nn@gmail.com` share Ann's budget.
 */
export function emailKey(email: string): RateLimitKey<'email'> {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf('@');
  if (at < 1) return { kind: 'email', value: address };
  let local = address.slice(0, at).split('+')[0] || address.slice(0, at);
  let domain = address.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replaceAll('.', '');
  return { kind: 'email', value: `${local}@${domain}` };
}

/**
 * Keyed on the IPv4 address, or an IPv6 address's /64: one connection usually
 * holds a whole /64, so a full address would be a fresh budget per request.
 */
export function ipKey(headers: Headers): RateLimitKey<'ip'> {
  const ip = clientIp(headers);
  return { kind: 'ip', value: ip ? ipBucket(ip) : 'unknown' };
}

/** An IPv6 address's first four groups (its /64); anything else as is. */
export function ipBucket(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * The visitor's IP: the first `x-forwarded-for` hop, which Vercel's edge sets
 * itself (a client can't spoof it there), or `x-real-ip`. Null when neither.
 */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || null;
}

/** What Redis stores for a key: a hash, never the address or IP itself. */
export function storedKey(key: RateLimitKey): string {
  return createHash('sha256').update(`${key.kind}:${key.value}`).digest('base64url');
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/** The slice of `Ratelimit` used here, so tests can inject a fake. */
export interface Limiter {
  limit(key: string): Promise<{ success: boolean; reset: number; reason?: string }>;
}

/**
 * How long a check waits for Redis: 2 s, against tens of milliseconds when
 * healthy. On a timeout the SDK resolves `success: true, reason: 'timeout'`
 * rather than throwing, so `rateLimit` treats that as a store failure too.
 */
export const STORE_TIMEOUT_MS = 2_000;

let limiters: Partial<Record<LimiterName, Limiter>> | null = null;
let warned = false;

/**
 * Every key this app writes starts with `cook:`. The Redis database is shared
 * with Wishlist (one free Upstash database per account), whose limiters may
 * carry the same names; without the app prefix, someone using both apps would
 * spend one sign-in allowance across the two.
 */
export function limiterPrefix(name: LimiterName): string {
  return `cook:rl:${name}`;
}

function redisCredentials(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();
  return url && token ? { url, token } : null;
}

function getLimiters(): Partial<Record<LimiterName, Limiter>> {
  if (limiters) return limiters;
  const credentials = redisCredentials();
  if (!credentials) {
    if (!warned && process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'development') {
      console.warn('[rateLimit] No Upstash Redis credentials: rate limiting is off');
    }
    warned = true;
    return (limiters = {});
  }
  const redis = new Redis(credentials);
  const built: Partial<Record<LimiterName, Limiter>> = {};
  for (const [name, spec] of Object.entries(LIMITS) as [LimiterName, LimiterSpec][]) {
    built[name] = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(spec.tokens, spec.window),
      prefix: limiterPrefix(name),
      timeout: STORE_TIMEOUT_MS,
      // Upstash analytics would store raw keys and add a write to every check.
      analytics: false,
    });
  }
  return (limiters = built);
}

function storeFailure(name: LimiterName, reason: string): RateLimitResult {
  const { policy, keyKind } = LIMITS[name];
  console.error(JSON.stringify({ event: 'rate_limit_store_error', name, keyKind, policy, reason }));
  return policy === 'fail-open' ? { ok: true } : { ok: false, retryAfterSeconds: 60 };
}

/**
 * Spend one request from `name`'s budget for `key`. A key of the wrong kind for
 * the limiter is a type error.
 */
export async function rateLimit<N extends LimiterName>(
  name: N,
  key: RateLimitKey<(typeof LIMITS)[N]['keyKind']>
): Promise<RateLimitResult> {
  const limiter = getLimiters()[name];
  if (!limiter) return { ok: true };

  let result: Awaited<ReturnType<Limiter['limit']>>;
  try {
    result = await limiter.limit(storedKey(key));
  } catch (error) {
    // Only the error's name: an Upstash error quotes the command, key included.
    return storeFailure(name, error instanceof Error ? error.name : 'unknown');
  }
  if (result.reason === 'timeout') return storeFailure(name, 'timeout');
  if (result.success) return { ok: true };

  console.warn(JSON.stringify({ event: 'rate_limited', name, keyKind: LIMITS[name].keyKind }));
  return {
    ok: false,
    retryAfterSeconds: Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)),
  };
}

/** "Try again in 4 minutes", for a refused request. */
export function retryAfterText(seconds: number, t: Translate = tEn): string {
  if (seconds < 60) return t('rate.inAMinute');
  return t('rate.inMinutes', { count: Math.ceil(seconds / 60) });
}

/** A 429 for a route handler. */
export function tooManyRequests(result: { retryAfterSeconds: number }, error: string): Response {
  return Response.json(
    { error },
    { status: 429, headers: { 'Retry-After': String(result.retryAfterSeconds) } }
  );
}

/** Tests only: inject fake limiters, or `null` to go back to the environment's. */
export function __setLimiters(fakes: Partial<Record<LimiterName, Limiter>> | null): void {
  limiters = fakes;
  warned = false;
}
