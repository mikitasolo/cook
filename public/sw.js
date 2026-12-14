/*
 * Cook's service worker (COOK-23): read recipes you opened when you're offline.
 *
 * Hand-written on purpose, small enough to read in one go. The rules, and why
 * (docs/agents/backend.md, "Offline recipes"):
 *
 * - Registered only for a signed-in person on a production build
 *   (components/offline/OfflineSync.tsx), never for a signed-out visitor.
 * - Keeps only the recipe pages (and their cook mode) the person opened: the
 *   page asks with a "remember" message after it renders, and this worker
 *   fetches that one page again with the person's own cookie. No API answer,
 *   list, search or other page is ever stored. Plus the /offline page and the
 *   build's own /_next/static files, which hold no one's data.
 * - At most MAX_RECIPES pages, none older than MAX_AGE_MS.
 * - Everything is wiped on sign-out and account deletion (the page clears the
 *   caches and unregisters this worker, and /sign-in does it again), when the
 *   server sends a navigation to /sign-in (signed out, or the session ended
 *   elsewhere), and when a different person signs in.
 * - A recipe that now answers 404 (deleted, or no longer shared) is dropped
 *   the next time it's opened online.
 * - Online, every page comes from the network; the cache answers only when the
 *   network fails.
 *
 * Names shared with the pages live in lib/offline/constants.ts;
 * test/unit/offlineSw.test.ts runs this file against them.
 */
'use strict';

const CACHE_PREFIX = 'cook-';
const RECIPES_CACHE = 'cook-recipes-v1';
const STATIC_CACHE = 'cook-static-v1';
const META_CACHE = 'cook-meta-v1';
const CURRENT_CACHES = [RECIPES_CACHE, STATIC_CACHE, META_CACHE];
const SAVED_AT_HEADER = 'x-cook-saved-at';
const TITLE_HEADER = 'x-cook-title';
const BACKGROUND_SAVE_HEADER = 'x-cook-offline-save';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_RECIPES = 60;
const MAX_STATIC = 400;
const OFFLINE_PAGE_REFRESH_MS = 24 * 60 * 60 * 1000;
const REMEMBER_FRESH_MS = 60 * 1000;
const RECIPE_PATH =
  /^\/recipes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/cook)?$/;
const EDIT_PATH =
  /^(\/recipes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/edit$/;
// Recipes whose edit page was opened since they were last kept (in memory: a
// restarted worker only loses the freshness shortcut's exception for a minute).
const edited = new Set();
const OFFLINE_PATH = '/offline';
const SIGN_IN_PATH = '/sign-in';
const USER_KEY = '/__cook/user';
const STATIC_PREFIX = '/_next/static/';
const STATIC_IN_HTML = /\/_next\/static\/[^"'\s\\<>()]+/g;
const GONE = [403, 404, 410];
const KEPT_HEADERS = [
  'content-type',
  'content-security-policy',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
];

// Cache writes run one at a time, so a wipe can't interleave with a save.
let chain = Promise.resolve();
function serial(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

function sameOriginPath(url) {
  const parsed = new URL(url, self.location.origin);
  return parsed.origin === self.location.origin ? parsed.pathname : null;
}

function keyFor(path) {
  return new URL(path, self.location.origin).toString();
}

function isHtml(response) {
  return (response.headers.get('content-type') || '').includes('text/html');
}

/**
 * The headers a kept page is served with offline: its type and the security
 * headers it came with (next.config.ts), so a saved page runs under the same
 * CSP as the live one. Nothing else (no cookies, no caching hints).
 */
function keptHeaders(response) {
  const headers = { 'content-type': 'text/html; charset=utf-8' };
  for (const name of KEPT_HEADERS) {
    const value = response.headers.get(name);
    if (value) headers[name] = value;
  }
  return headers;
}

/** Whether the server sent this response to the sign-in page: nobody is signed in. */
function landedOnSignIn(response) {
  return Boolean(response.url) && sameOriginPath(response.url) === SIGN_IN_PATH;
}

async function wipe() {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name))
  );
}

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** The recipe's title from the page's <title>, without the " · Cook" suffix. */
function titleOf(html) {
  const match = /<title>([^<]*)<\/title>/.exec(html);
  if (!match) return '';
  return decodeEntities(match[1])
    .replace(/\s·\sCook$/, '')
    .trim()
    .slice(0, 200);
}

/** Caches the build files a cached page needs (scripts, styles, fonts), which hold no one's data. */
async function cacheAssets(html) {
  const cache = await caches.open(STATIC_CACHE);
  const paths = [...new Set(html.match(STATIC_IN_HTML) || [])];
  await Promise.all(
    paths.map(async (path) => {
      if (await cache.match(keyFor(path))) return;
      try {
        const response = await fetch(keyFor(path));
        if (response.ok) await cache.put(keyFor(path), response);
      } catch {
        // Offline again, or gone: the page still reads without it.
      }
    })
  );
  await trimStatic();
}

/**
 * Keeps the static cache under MAX_STATIC without breaking a kept page: files
 * a kept recipe or the /offline page names are never dropped; of the rest
 * (chunks loaded later, earlier deploys), the oldest go first.
 */
async function trimStatic() {
  const cache = await caches.open(STATIC_CACHE);
  const keys = await cache.keys();
  if (keys.length <= MAX_STATIC) return;
  const needed = new Set();
  for (const name of [RECIPES_CACHE, META_CACHE]) {
    const pages = await caches.open(name);
    for (const request of await pages.keys()) {
      const response = await pages.match(request);
      if (!response || !isHtml(response)) continue;
      for (const path of (await response.text()).match(STATIC_IN_HTML) || []) {
        needed.add(keyFor(path));
      }
    }
  }
  const spare = keys.filter((request) => !needed.has(request.url));
  const excess = keys.length - MAX_STATIC;
  await Promise.all(spare.slice(0, excess).map((request) => cache.delete(request)));
}

async function savedAt(response) {
  return Number(response.headers.get(SAVED_AT_HEADER)) || 0;
}

/** Drops saved recipes older than MAX_AGE_MS, then the oldest beyond MAX_RECIPES. */
async function prune(now) {
  const cache = await caches.open(RECIPES_CACHE);
  const entries = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    const at = response ? await savedAt(response) : 0;
    if (now - at > MAX_AGE_MS) await cache.delete(request);
    else entries.push({ request, at });
  }
  entries.sort((a, b) => b.at - a.at);
  await Promise.all(entries.slice(MAX_RECIPES).map((e) => cache.delete(e.request)));
}

async function forget(path) {
  const cache = await caches.open(RECIPES_CACHE);
  await cache.delete(keyFor(path));
}

/** Saves the recipe page at `path`, fetched fresh with the person's own cookie. */
async function remember(path) {
  if (typeof path !== 'string') return;
  // The edit page is never kept, but opening it means the recipe may change:
  // its next visit is fetched again, however fresh the copy.
  const editing = EDIT_PATH.exec(path);
  if (editing) {
    edited.add(editing[1]);
    return;
  }
  if (!RECIPE_PATH.test(path)) return;
  // Kept moments ago (flipping between a recipe and its cook mode): no second
  // server render for it.
  const recipe = path.replace(/\/cook$/, '');
  const kept = await (await caches.open(RECIPES_CACHE)).match(keyFor(path));
  const fresh = kept && Date.now() - (await savedAt(kept)) < REMEMBER_FRESH_MS;
  if (fresh && !edited.has(recipe)) return;
  edited.delete(recipe);
  let response;
  try {
    response = await fetch(keyFor(path), {
      credentials: 'same-origin',
      // Marked as the worker's, not the person's: it never counts as opening
      // the cookbook (its unread dot).
      headers: { accept: 'text/html', [BACKGROUND_SAVE_HEADER]: '1' },
    });
  } catch {
    return;
  }
  if (landedOnSignIn(response)) return wipe();
  if (GONE.includes(response.status)) return forget(path);
  if (response.status !== 200 || response.redirected || !isHtml(response)) return;
  const html = await response.text();
  // Next marks a not-found page noindex: a recipe that's gone, whatever the status.
  if (/<meta name="robots" content="noindex"/.test(html)) return forget(path);
  const now = Date.now();
  const cache = await caches.open(RECIPES_CACHE);
  await cache.put(
    keyFor(path),
    new Response(html, {
      status: 200,
      headers: {
        ...keptHeaders(response),
        [SAVED_AT_HEADER]: String(now),
        [TITLE_HEADER]: encodeURIComponent(titleOf(html)),
      },
    })
  );
  await prune(now);
  await cacheAssets(html);
}

/** Keeps the /offline page (with its build files) to answer navigations nothing else can. */
async function cacheOfflinePage(now) {
  const cache = await caches.open(META_CACHE);
  const kept = await cache.match(keyFor(OFFLINE_PATH));
  // Fetched at most once a day (or after a wipe), not on every app start.
  if (kept && now - (await savedAt(kept)) < OFFLINE_PAGE_REFRESH_MS) return;
  try {
    const response = await fetch(keyFor(OFFLINE_PATH), { credentials: 'same-origin' });
    if (response.status !== 200 || response.redirected || !isHtml(response)) return;
    const html = await response.text();
    await cache.put(
      keyFor(OFFLINE_PATH),
      new Response(html, { headers: { ...keptHeaders(response), [SAVED_AT_HEADER]: String(now) } })
    );
    await cacheAssets(html);
  } catch {
    // Offline: try again next time the app opens.
  }
}

async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A different person signed in: nothing the last one saved stays. */
async function setUser(userId) {
  if (typeof userId !== 'string' || !userId) return;
  // Stored hashed: the cache holds no account id in the clear.
  const key = await digest(userId);
  const stored = await (await caches.open(META_CACHE)).match(keyFor(USER_KEY));
  if (!stored || (await stored.text()) !== key) {
    await wipe();
    await (await caches.open(META_CACHE)).put(keyFor(USER_KEY), new Response(key));
  }
  const now = Date.now();
  await prune(now);
  await cacheOfflinePage(now);
}

async function fromCache(cacheName, path, now) {
  const cache = await caches.open(cacheName);
  const response = await cache.match(keyFor(path));
  if (!response) return undefined;
  if (cacheName === RECIPES_CACHE && now - (await savedAt(response)) > MAX_AGE_MS) {
    await cache.delete(keyFor(path));
    return undefined;
  }
  return response;
}

async function navigate(event, url) {
  const path = url.pathname;
  try {
    const response = await fetch(event.request);
    // Only the sign-in page itself means signed out. A navigation's redirect
    // reaches us opaque, with the requested URL: a signed-in person opening
    // /sign-in is redirected back into the app and must keep their recipes.
    if (response.type !== 'opaqueredirect' && response.status === 200 && landedOnSignIn(response)) {
      event.waitUntil(serial(wipe));
    } else if (RECIPE_PATH.test(path) && GONE.includes(response.status)) {
      event.waitUntil(serial(() => forget(path)));
    }
    return response;
  } catch {
    const now = Date.now();
    if (RECIPE_PATH.test(path)) {
      const saved = await fromCache(RECIPES_CACHE, path, now);
      if (saved) return saved;
    }
    if (path === OFFLINE_PATH) {
      return (await fromCache(META_CACHE, OFFLINE_PATH, now)) || Response.error();
    }
    // To /offline at its own address (the page hydrates where it was rendered),
    // remembering where "Try again" goes.
    const from = encodeURIComponent(path + url.search);
    return Response.redirect(keyFor(`${OFFLINE_PATH}?from=${from}`), 302);
  }
}

/**
 * Build files: from the cache first, else the network. The cache is only ever
 * a help: a failed read or write (a full disk) never fails the request.
 */
async function staticAsset(event) {
  const request = event.request;
  let cache = null;
  try {
    cache = await caches.open(STATIC_CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
  } catch {
    // Unreadable cache: the network answers.
  }
  const response = await fetch(request);
  if (cache && response.ok && response.type === 'basic') {
    const copy = response.clone();
    event.waitUntil(
      cache
        .put(request, copy)
        .then(() => serial(trimStatic))
        .catch(() => {})
    );
  }
  return response;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.includes(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'user') event.waitUntil(serial(() => setUser(data.user)));
  else if (data.type === 'remember') event.waitUntil(serial(() => remember(data.path)));
  else if (data.type === 'wipe') event.waitUntil(serial(wipe));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(navigate(event, url));
  else if (url.pathname.startsWith(STATIC_PREFIX)) event.respondWith(staticAsset(event));
});
