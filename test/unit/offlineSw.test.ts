import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPersonReading } from '@/lib/activity/reading';
import {
  BACKGROUND_SAVE_HEADER,
  CACHE_PREFIX,
  MAX_AGE_MS,
  RECIPE_PATH,
  RECIPES_CACHE,
  SAVED_AT_HEADER,
  TITLE_HEADER,
} from '@/lib/offline/constants';
import { listSavedRecipes } from '@/lib/offline/saved';
import { FakeCacheStorage } from '../offlineCaches';

/**
 * The service worker's cache rules (COOK-23), run for real: public/sw.js is
 * evaluated in a sandbox with an in-memory Cache API and a fake fetch, and its
 * install / activate / message / fetch handlers are driven like a browser would.
 */

const ORIGIN = 'https://cook.test';
const SOURCE = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8');
const RECIPE_ID = '0b9f6a52-3c1e-4d7a-9f0e-6a1b2c3d4e5f';
const RECIPE = `/recipes/${RECIPE_ID}`;
const OTHER = '/recipes/1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const STATIC_CACHE = 'cook-static-v1';
const META_CACHE = 'cook-meta-v1';
const DAY = 24 * 60 * 60 * 1000;

type Handler = (event: unknown) => void;
type FetchAnswer = Response | Error | Promise<Response>;

function page(title: string, extra = '') {
  return new Response(
    `<!DOCTYPE html><html><head><title>${title}</title>` +
      `<script src="/_next/static/chunks/app.js"></script>` +
      `<link rel="stylesheet" href="/_next/static/css/app.css">${extra}</head><body>${title}</body></html>`,
    {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'self'",
        'cache-control': 'private, no-store',
        vary: 'RSC',
      },
    }
  );
}

function landedAt(response: Response, path: string) {
  Object.defineProperty(response, 'redirected', { value: true });
  Object.defineProperty(response, 'url', { value: ORIGIN + path });
  return response;
}

function setup() {
  const handlers = new Map<string, Handler>();
  const caches = new FakeCacheStorage();
  const answers = new Map<string, FetchAnswer>();
  const fetch = vi.fn(async (input: string | { url: string }, init?: RequestInit) => {
    void init;
    const url = typeof input === 'string' ? input : input.url;
    const answer = answers.get(url);
    if (answer === undefined) throw new TypeError('Failed to fetch');
    if (answer instanceof Error) throw answer;
    const response = await answer;
    if (!response.url) Object.defineProperty(response, 'url', { value: url });
    // A browser's same-origin answer is "basic"; a constructed Response is "default".
    if (response.type === 'default') Object.defineProperty(response, 'type', { value: 'basic' });
    return response;
  });
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => {}) },
  };
  vm.runInNewContext(SOURCE, {
    self,
    caches,
    fetch,
    Date,
    URL,
    Response,
    Request,
    Headers,
    TextEncoder,
    crypto: globalThis.crypto,
    console,
  });

  async function dispatch(type: string, fields: object) {
    const waits: Promise<unknown>[] = [];
    let responded: Promise<Response> | undefined;
    handlers.get(type)!({
      ...fields,
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      respondWith: (p: Promise<Response>) => (responded = p),
    });
    const response = await responded;
    await Promise.all(waits);
    // Waits added while the response was being made.
    await Promise.all(waits);
    return response;
  }

  return {
    caches,
    fetch,
    answers,
    message: (data: unknown) => dispatch('message', { data }),
    navigate: (path: string) =>
      dispatch('fetch', { request: { method: 'GET', mode: 'navigate', url: ORIGIN + path } }),
    request: (url: string, method = 'GET', mode = 'cors') =>
      dispatch('fetch', { request: { method, mode, url } }),
    activate: () => dispatch('activate', {}),
    install: () => dispatch('install', {}),
  };
}

let sw: ReturnType<typeof setup>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  sw = setup();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function rememberRecipe(path = RECIPE, title = 'Borscht · Cook') {
  sw.answers.set(ORIGIN + path, page(title));
  sw.answers.set(`${ORIGIN}/_next/static/chunks/app.js`, new Response('js'));
  sw.answers.set(`${ORIGIN}/_next/static/css/app.css`, new Response('css'));
  await sw.message({ type: 'remember', path });
}

describe('remember: only the recipes the person opened', () => {
  it('keeps a recipe page, fetched with their own cookie, with its title, time and build files', async () => {
    await rememberRecipe(RECIPE, 'Borscht &amp; rye · Cook');

    expect(sw.fetch).toHaveBeenCalledWith(
      ORIGIN + RECIPE,
      expect.objectContaining({ credentials: 'same-origin' })
    );
    const cached = await (await sw.caches.open(RECIPES_CACHE)).match(ORIGIN + RECIPE);
    expect(await cached!.text()).toContain('Borscht &amp; rye');
    expect(decodeURIComponent(cached!.headers.get(TITLE_HEADER)!)).toBe('Borscht & rye');
    expect(Number(cached!.headers.get(SAVED_AT_HEADER))).toBe(Date.now());
    // Served offline under the same CSP; nothing else of the live answer is kept.
    expect(cached!.headers.get('content-security-policy')).toBe("default-src 'self'");
    expect(cached!.headers.get('cache-control')).toBeNull();
    expect(cached!.headers.get('vary')).toBeNull();
    expect(sw.caches.urls(STATIC_CACHE).sort()).toEqual([
      `${ORIGIN}/_next/static/chunks/app.js`,
      `${ORIGIN}/_next/static/css/app.css`,
    ]);
  });

  // regression: COOK-48. Opening a recipe marks its cookbook seen (the unread
  // dot); the worker's background copy must say it isn't the person reading.
  it('marks its background fetch as its own, so the page is not counted as a visit', async () => {
    await rememberRecipe();
    const [, init] = sw.fetch.mock.calls.find(([url]) => url === ORIGIN + RECIPE)!;
    const headers = new Headers(init?.headers);
    expect(headers.get(BACKGROUND_SAVE_HEADER)).toBe('1');
    expect(isPersonReading(headers)).toBe(false);
  });

  it('does not fetch a recipe kept less than a minute ago, unless its edit page was opened', async () => {
    await rememberRecipe();
    sw.fetch.mockClear();
    vi.setSystemTime(Date.now() + 30_000);
    await rememberRecipe();
    expect(sw.fetch).not.toHaveBeenCalled();

    await sw.message({ type: 'remember', path: `${RECIPE}/edit` });
    expect(sw.fetch).not.toHaveBeenCalled();
    await rememberRecipe();
    expect(sw.fetch).toHaveBeenCalledWith(ORIGIN + RECIPE, expect.anything());

    sw.fetch.mockClear();
    vi.setSystemTime(Date.now() + 61_000);
    await rememberRecipe();
    expect(sw.fetch).toHaveBeenCalledWith(ORIGIN + RECIPE, expect.anything());
  });

  it('keeps cook mode too', async () => {
    await rememberRecipe(`${RECIPE}/cook`);
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([`${ORIGIN}${RECIPE}/cook`]);
  });

  it.each([
    ['the edit page', `${RECIPE}/edit`],
    ['a cookbook', `/cookbooks/${RECIPE_ID}`],
    ['home', '/'],
    ['search', '/search?q=soup'],
    ['the shopping list', '/shopping-list'],
    ['an API route', `/api/photos/${RECIPE_ID}`],
    ['the data export', '/account/export'],
    ['a recipe with a query', `${RECIPE}?x=1`],
    ['another origin', `https://evil.test${RECIPE}`],
    ['a protocol-relative path', `//evil.test${RECIPE}`],
    ['a non-uuid id', '/recipes/abc'],
    ['not a string', 42],
  ])('never fetches or keeps %s', async (_, path) => {
    await sw.message({ type: 'remember', path });
    expect(sw.fetch).not.toHaveBeenCalled();
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('ignores messages that are not commands', async () => {
    await sw.message(null);
    await sw.message('remember');
    await sw.message({ type: 'something' });
    expect(sw.fetch).not.toHaveBeenCalled();
  });

  it('wipes everything when the server sends the fetch to sign-in (signed out)', async () => {
    await rememberRecipe(OTHER);
    sw.answers.set(ORIGIN + RECIPE, landedAt(page('Sign in · Cook'), '/sign-in'));
    await sw.message({ type: 'remember', path: RECIPE });
    expect(await sw.caches.keys()).toEqual([]);
  });

  it.each([403, 404, 410])('drops a kept recipe that now answers %i', async (status) => {
    await rememberRecipe();
    vi.setSystemTime(Date.now() + 61_000);
    sw.answers.set(ORIGIN + RECIPE, new Response('gone', { status }));
    await sw.message({ type: 'remember', path: RECIPE });
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('drops a kept recipe whose page is now the not-found page', async () => {
    await rememberRecipe();
    vi.setSystemTime(Date.now() + 61_000);
    sw.answers.set(
      ORIGIN + RECIPE,
      page('Not found · Cook', '<meta name="robots" content="noindex"/>')
    );
    await sw.message({ type: 'remember', path: RECIPE });
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('keeps the old copy on a server error, a non-HTML answer, another redirect or no network', async () => {
    await rememberRecipe();
    const before = Number(
      (await (await sw.caches.open(RECIPES_CACHE)).match(ORIGIN + RECIPE))!.headers.get(
        SAVED_AT_HEADER
      )
    );
    vi.setSystemTime(Date.now() + 61_000);
    for (const answer of [
      new Response('boom', { status: 500 }),
      new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
      landedAt(page('Home · Cook'), '/'),
      new TypeError('Failed to fetch'),
    ]) {
      sw.answers.set(ORIGIN + RECIPE, answer);
      await sw.message({ type: 'remember', path: RECIPE });
    }
    const kept = await (await sw.caches.open(RECIPES_CACHE)).match(ORIGIN + RECIPE);
    expect(Number(kept!.headers.get(SAVED_AT_HEADER))).toBe(before);
  });

  it('keeps at most 60 recipes, dropping the least recently opened', async () => {
    const ids = Array.from(
      { length: 61 },
      (_, i) => `/recipes/00000000-0000-4000-8000-${String(i).padStart(12, '0')}`
    );
    for (const path of ids) {
      vi.setSystemTime(Date.now() + 1000);
      await rememberRecipe(path);
    }
    const kept = sw.caches.urls(RECIPES_CACHE);
    expect(kept).toHaveLength(60);
    expect(kept).not.toContain(ORIGIN + ids[0]);
    expect(kept).toContain(ORIGIN + ids[60]);
  });

  it('drops recipes kept longer than 30 days', async () => {
    await rememberRecipe(OTHER);
    vi.setSystemTime(Date.now() + MAX_AGE_MS + DAY);
    await rememberRecipe(RECIPE);
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([ORIGIN + RECIPE]);
  });
});

describe('who is signed in', () => {
  it('keeps the recipes when the same person comes back, and stores no id in the clear', async () => {
    await sw.message({ type: 'user', user: 'user-a' });
    await rememberRecipe();
    await sw.message({ type: 'user', user: 'user-a' });
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([ORIGIN + RECIPE]);
    const stored = await (await sw.caches.open(META_CACHE)).match(`${ORIGIN}/__cook/user`);
    expect(await stored!.text()).toMatch(/^[0-9a-f]{64}$/);
  });

  it('wipes the last person’s recipes when someone else signs in', async () => {
    await sw.message({ type: 'user', user: 'user-a' });
    await rememberRecipe();
    await sw.message({ type: 'user', user: 'user-b' });
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('keeps the offline page, with its build files', async () => {
    sw.answers.set(`${ORIGIN}/offline`, page('You’re offline · Cook'));
    sw.answers.set(`${ORIGIN}/_next/static/chunks/app.js`, new Response('js'));
    sw.answers.set(`${ORIGIN}/_next/static/css/app.css`, new Response('css'));
    await sw.message({ type: 'user', user: 'user-a' });
    expect(sw.caches.urls(META_CACHE)).toContain(`${ORIGIN}/offline`);
    expect(sw.caches.urls(STATIC_CACHE)).toHaveLength(2);

    // Not again on every app start: once a day.
    sw.fetch.mockClear();
    await sw.message({ type: 'user', user: 'user-a' });
    expect(sw.fetch).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + DAY);
    sw.answers.set(`${ORIGIN}/offline`, page('You’re offline · Cook'));
    await sw.message({ type: 'user', user: 'user-a' });
    expect(sw.fetch).toHaveBeenCalledWith(`${ORIGIN}/offline`, expect.anything());
  });

  it('ignores a user message without an id', async () => {
    await rememberRecipe();
    await sw.message({ type: 'user', user: '' });
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([ORIGIN + RECIPE]);
  });
});

describe('wiping', () => {
  it('deletes every Cook cache and nothing else', async () => {
    await rememberRecipe();
    await sw.caches.open('someone-elses-cache');
    await sw.message({ type: 'wipe' });
    expect(await sw.caches.keys()).toEqual(['someone-elses-cache']);
  });

  // regression: a recipe fetched just before sign-out landed in the cache after
  // the wipe; cache writes now run one at a time, in the order asked.
  it('a wipe asked while a recipe is still being fetched leaves nothing behind', async () => {
    let finish!: (r: Response) => void;
    sw.answers.set(ORIGIN + RECIPE, new Promise<Response>((resolve) => (finish = resolve)));
    const remembering = sw.message({ type: 'remember', path: RECIPE });
    const wiping = sw.message({ type: 'wipe' });
    finish(page('Borscht · Cook'));
    await Promise.all([remembering, wiping]);
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('activating a new version drops old Cook caches only', async () => {
    await sw.caches.open('cook-recipes-v0');
    await sw.caches.open(RECIPES_CACHE);
    await sw.caches.open('other-app');
    await sw.install();
    await sw.activate();
    expect((await sw.caches.keys()).sort()).toEqual([RECIPES_CACHE, 'other-app']);
  });
});

describe('navigations', () => {
  it('online, pages come from the network and are not kept by themselves', async () => {
    sw.answers.set(ORIGIN + RECIPE, page('Borscht · Cook'));
    const response = await sw.navigate(RECIPE);
    expect(await response!.text()).toContain('Borscht');
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('online, landing on sign-in wipes everything', async () => {
    await rememberRecipe();
    sw.answers.set(`${ORIGIN}/`, landedAt(page('Sign in · Cook'), '/sign-in'));
    await sw.navigate('/');
    expect(await sw.caches.keys()).toEqual([]);
  });

  // A navigation's redirect reaches the worker opaque; the browser then follows
  // it with a second navigation, to /sign-in itself, and that one wipes.
  it('online, opening the sign-in page wipes everything', async () => {
    await rememberRecipe();
    sw.answers.set(`${ORIGIN}/sign-in?next=%2F`, page('Sign in · Cook'));
    await sw.navigate('/sign-in?next=%2F');
    expect(await sw.caches.keys()).toEqual([]);
  });

  // regression: a signed-in person opening /sign-in is redirected back into the
  // app; that redirect reaches the worker opaque, with /sign-in as its URL, and
  // wiped their recipes.
  it('online, a signed-in person sent away from /sign-in keeps their recipes', async () => {
    await rememberRecipe();
    const redirect = new Response(null, { status: 200 });
    Object.defineProperty(redirect, 'type', { value: 'opaqueredirect' });
    Object.defineProperty(redirect, 'status', { value: 0 });
    sw.answers.set(`${ORIGIN}/sign-in?next=%2F`, redirect);
    await sw.navigate('/sign-in?next=%2F');
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([ORIGIN + RECIPE]);
  });

  it('online, a kept recipe that is now gone is dropped', async () => {
    await rememberRecipe();
    sw.answers.set(ORIGIN + RECIPE, new Response('nope', { status: 404 }));
    const response = await sw.navigate(RECIPE);
    expect(response!.status).toBe(404);
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('offline, a kept recipe is served from the cache', async () => {
    await rememberRecipe();
    sw.answers.clear();
    const response = await sw.navigate(RECIPE);
    expect(await response!.text()).toContain('Borscht');
  });

  it('offline, a recipe kept longer than 30 days is not served', async () => {
    await rememberRecipe();
    sw.answers.clear();
    vi.setSystemTime(Date.now() + MAX_AGE_MS + DAY);
    const response = await sw.navigate(RECIPE);
    expect(response!.status).toBe(302);
    expect(sw.caches.urls(RECIPES_CACHE)).toEqual([]);
  });

  it('offline, anything else goes to /offline, remembering where it was going', async () => {
    const response = await sw.navigate('/cookbooks/x?sort=new');
    expect(response!.status).toBe(302);
    expect(response!.headers.get('location')).toBe(
      `${ORIGIN}/offline?from=${encodeURIComponent('/cookbooks/x?sort=new')}`
    );
  });

  it('offline, /offline is the kept offline page, or the browser’s own error without one', async () => {
    expect((await sw.navigate('/offline?from=%2F'))!.type).toBe('error');
    sw.answers.set(`${ORIGIN}/offline`, page('You’re offline · Cook'));
    await sw.message({ type: 'user', user: 'user-a' });
    sw.answers.clear();
    expect(await (await sw.navigate('/offline?from=%2F'))!.text()).toContain('offline');
  });

  // regression: a full disk (a failing cache write) failed the script's
  // request while online.
  it('a cache that cannot be read or written never fails a build file', async () => {
    const cache = await sw.caches.open(STATIC_CACHE);
    cache.put = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));
    sw.answers.set(`${ORIGIN}/_next/static/chunks/a.js`, new Response('a'));
    expect(await (await sw.request(`${ORIGIN}/_next/static/chunks/a.js`))!.text()).toBe('a');

    cache.match = () => Promise.reject(new Error('broken'));
    sw.answers.set(`${ORIGIN}/_next/static/chunks/a.js`, new Response('a2'));
    expect(await (await sw.request(`${ORIGIN}/_next/static/chunks/a.js`))!.text()).toBe('a2');
  });

  // regression: trimming by age dropped the framework chunks every kept page needs.
  it('keeps the static cache at 400 files without dropping one a kept page needs', async () => {
    const cache = await sw.caches.open(STATIC_CACHE);
    await cache.put(`${ORIGIN}/_next/static/chunks/app.js`, new Response('js'));
    await cache.put(`${ORIGIN}/_next/static/css/app.css`, new Response('css'));
    for (let i = 0; i < 400; i++) {
      await cache.put(`${ORIGIN}/_next/static/old/${i}.js`, new Response(''));
    }
    await rememberRecipe();
    const urls = sw.caches.urls(STATIC_CACHE);
    expect(urls).toHaveLength(400);
    expect(urls).toContain(`${ORIGIN}/_next/static/chunks/app.js`);
    expect(urls).toContain(`${ORIGIN}/_next/static/css/app.css`);
    expect(urls).not.toContain(`${ORIGIN}/_next/static/old/0.js`);
    expect(urls).toContain(`${ORIGIN}/_next/static/old/399.js`);

    sw.answers.set(`${ORIGIN}/_next/static/chunks/new.js`, new Response('new'));
    await sw.request(`${ORIGIN}/_next/static/chunks/new.js`);
    expect(sw.caches.urls(STATIC_CACHE)).toHaveLength(400);
    expect(sw.caches.urls(STATIC_CACHE)).toContain(`${ORIGIN}/_next/static/chunks/app.js`);
  });

  it('serves build files from the cache first, and keeps new ones', async () => {
    sw.answers.set(`${ORIGIN}/_next/static/chunks/new.js`, new Response('new'));
    expect(await (await sw.request(`${ORIGIN}/_next/static/chunks/new.js`))!.text()).toBe('new');
    sw.answers.clear();
    expect(await (await sw.request(`${ORIGIN}/_next/static/chunks/new.js`))!.text()).toBe('new');
  });

  it('leaves API calls, other origins and non-GET requests alone', async () => {
    expect(await sw.request(`${ORIGIN}/api/photos`)).toBeUndefined();
    expect(await sw.request(`${ORIGIN}${RECIPE}?_rsc=1`)).toBeUndefined();
    expect(await sw.request(`https://evil.test/_next/static/x.js`)).toBeUndefined();
    expect(await sw.request(`${ORIGIN}${RECIPE}`, 'POST', 'navigate')).toBeUndefined();
    expect(sw.fetch).not.toHaveBeenCalled();
  });

  it('never keeps the shopping list: its actions are POSTs, its page is not a recipe', async () => {
    // The list loads and saves through server actions, posted to the page's own URL.
    expect(await sw.request(`${ORIGIN}/shopping-list`, 'POST')).toBeUndefined();
    expect(await sw.request(`${ORIGIN}${RECIPE}`, 'POST')).toBeUndefined();
    expect(sw.fetch).not.toHaveBeenCalled();
    sw.answers.set(`${ORIGIN}/shopping-list`, page('Shopping list · Cook'));
    await sw.navigate('/shopping-list');
    for (const cache of [RECIPES_CACHE, STATIC_CACHE, META_CACHE]) {
      expect(sw.caches.urls(cache)).toEqual([]);
    }
  });
});

describe('the pages read what the worker wrote', () => {
  it('sw.js repeats lib/offline/constants.ts exactly', () => {
    expect(SOURCE).toContain(`/${RECIPE_PATH.source}/`);
    for (const name of [
      CACHE_PREFIX,
      RECIPES_CACHE,
      SAVED_AT_HEADER,
      TITLE_HEADER,
      BACKGROUND_SAVE_HEADER,
    ]) {
      expect(SOURCE).toContain(`'${name}'`);
    }
    expect(SOURCE).toContain(`const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;`);
    expect(MAX_AGE_MS).toBe(30 * DAY);
  });

  it('lists kept recipes (not cook mode) newest first, with their titles', async () => {
    await rememberRecipe(OTHER, 'Pelmeni · Cook');
    vi.setSystemTime(Date.now() + 1000);
    await rememberRecipe(RECIPE, 'Borscht · Cook');
    await rememberRecipe(`${RECIPE}/cook`, 'Borscht · Cook');
    vi.stubGlobal('caches', sw.caches);
    const saved = await listSavedRecipes();
    expect(saved.map((r) => [r.path, r.title])).toEqual([
      [RECIPE, 'Borscht'],
      [OTHER, 'Pelmeni'],
    ]);
    expect((await sw.caches.keys()).every((name) => name.startsWith(CACHE_PREFIX))).toBe(true);
  });
});
