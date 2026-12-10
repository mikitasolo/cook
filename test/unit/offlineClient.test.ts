import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_AGE_MS, RECIPES_CACHE, SAVED_AT_HEADER, TITLE_HEADER } from '@/lib/offline/constants';
import { listSavedRecipes, toSavedRecipe } from '@/lib/offline/saved';
import { FakeCacheStorage } from '../offlineCaches';

const RECIPE = '/recipes/0b9f6a52-3c1e-4d7a-9f0e-6a1b2c3d4e5f';
const NOW = Date.parse('2026-12-10T12:00:00Z');

function headers(title: string | null, savedAt: number | null) {
  const h = new Headers();
  if (title !== null) h.set(TITLE_HEADER, title);
  if (savedAt !== null) h.set(SAVED_AT_HEADER, String(savedAt));
  return h;
}

describe('toSavedRecipe', () => {
  it('reads the path, title and time the worker stored', () => {
    expect(
      toSavedRecipe(`https://cook.test${RECIPE}`, headers(encodeURIComponent('Борщ'), NOW), NOW)
    ).toEqual({ path: RECIPE, title: 'Борщ', savedAt: NOW });
  });

  it('skips other pages and copies past their age', () => {
    expect(toSavedRecipe('https://cook.test/offline', headers('x', NOW), NOW)).toBeNull();
    expect(toSavedRecipe(`https://cook.test${RECIPE}`, headers('x', null), NOW)).toBeNull();
    expect(
      toSavedRecipe(`https://cook.test${RECIPE}`, headers('x', NOW - MAX_AGE_MS - 1), NOW)
    ).toBeNull();
  });

  it('falls back to no title when it is missing or malformed', () => {
    expect(toSavedRecipe(`https://cook.test${RECIPE}`, headers(null, NOW), NOW)?.title).toBe('');
    expect(toSavedRecipe(`https://cook.test${RECIPE}`, headers('%E0%A4%A', NOW), NOW)?.title).toBe(
      ''
    );
  });
});

describe('listSavedRecipes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is empty without the Cache API or before anything was kept', async () => {
    expect(await listSavedRecipes(NOW)).toEqual([]);
    vi.stubGlobal('caches', new FakeCacheStorage());
    expect(await listSavedRecipes(NOW)).toEqual([]);
  });

  it('lists what is in the recipes cache', async () => {
    const storage = new FakeCacheStorage();
    await (
      await storage.open(RECIPES_CACHE)
    ).put(`https://cook.test${RECIPE}`, new Response('', { headers: headers('Soup', NOW) }));
    vi.stubGlobal('caches', storage);
    expect(await listSavedRecipes(NOW)).toEqual([{ path: RECIPE, title: 'Soup', savedAt: NOW }]);
  });

  it('lists cook mode only when the recipe page itself was not kept', async () => {
    const storage = new FakeCacheStorage();
    const cache = await storage.open(RECIPES_CACHE);
    const other = '/recipes/1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
    for (const path of [RECIPE, `${RECIPE}/cook`, `${other}/cook`]) {
      await cache.put(`https://cook.test${path}`, new Response('', { headers: headers('x', NOW) }));
    }
    vi.stubGlobal('caches', storage);
    expect((await listSavedRecipes(NOW)).map((r) => r.path).sort()).toEqual(
      [RECIPE, `${other}/cook`].sort()
    );
  });
});

describe('the pages’ side of the worker', () => {
  let storage: FakeCacheStorage;
  let worker: { postMessage: ReturnType<typeof vi.fn> };
  let registration: { active: typeof worker; unregister: ReturnType<typeof vi.fn> };
  let serviceWorker: {
    register: ReturnType<typeof vi.fn>;
    ready: Promise<typeof registration>;
    getRegistrations: ReturnType<typeof vi.fn>;
    addEventListener: (type: string, listener: () => void) => void;
  };
  let onControllerChange: (() => void) | undefined;

  beforeEach(async () => {
    vi.resetModules();
    storage = new FakeCacheStorage();
    await storage.open(RECIPES_CACHE);
    await storage.open('cook-static-v1');
    await storage.open('not-ours');
    worker = { postMessage: vi.fn() };
    registration = { active: worker, unregister: vi.fn(async () => true) };
    serviceWorker = {
      register: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
      getRegistrations: vi.fn(async () => [registration]),
      addEventListener: (type, listener) => {
        if (type === 'controllerchange') onControllerChange = listener;
      },
    };
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('navigator', { serviceWorker });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('registers the worker at the root and says who is signed in before any remember', async () => {
    const offline = await import('@/lib/offline/client');
    const remembering = offline.rememberForOffline(RECIPE);
    await offline.startOffline('user-1');
    await remembering;
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    // A remember asked before start has no worker to go to: nothing is sent for it.
    expect(worker.postMessage.mock.calls).toEqual([[{ type: 'user', user: 'user-1' }]]);
    await offline.rememberForOffline(RECIPE);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'remember', path: RECIPE });
  });

  it('sends nothing when registering fails', async () => {
    serviceWorker.register.mockRejectedValueOnce(new Error('blocked'));
    const offline = await import('@/lib/offline/client');
    await offline.startOffline('user-1');
    await offline.rememberForOffline(RECIPE);
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('clearing asks the worker to wipe, unregisters it, and deletes only Cook caches', async () => {
    const offline = await import('@/lib/offline/client');
    await offline.startOffline('user-1');
    await offline.clearOfflineData();
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'wipe' });
    expect(registration.unregister).toHaveBeenCalled();
    expect(await storage.keys()).toEqual(['not-ours']);
    // After a wipe, nothing more is remembered until the worker is started again.
    worker.postMessage.mockClear();
    await offline.rememberForOffline(RECIPE);
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  // regression: messages went to the worker saved at start, which a deploy's
  // new worker had replaced, so they were dropped.
  it('talks to the worker in charge now, and tells a new one who is signed in', async () => {
    const offline = await import('@/lib/offline/client');
    await offline.startOffline('user-1');
    const next = { postMessage: vi.fn() };
    serviceWorker.ready = Promise.resolve({ ...registration, active: next });
    onControllerChange!();
    await offline.rememberForOffline(RECIPE);
    expect(next.postMessage.mock.calls).toEqual([
      [{ type: 'user', user: 'user-1' }],
      [{ type: 'remember', path: RECIPE }],
    ]);
  });

  // regression: a worker that couldn't be reached kept the caches from being deleted.
  it('clearing deletes the caches even when the worker cannot be reached', async () => {
    serviceWorker.getRegistrations.mockRejectedValueOnce(new Error('InvalidStateError'));
    const offline = await import('@/lib/offline/client');
    await offline.clearOfflineData();
    expect(await storage.keys()).toEqual(['not-ours']);
  });

  it('resumes for the same person after a sign-out that failed, and not before one', async () => {
    const offline = await import('@/lib/offline/client');
    await offline.resumeOffline();
    expect(serviceWorker.register).not.toHaveBeenCalled();
    await offline.startOffline('user-1');
    await offline.clearOfflineData();
    worker.postMessage.mockClear();
    await offline.resumeOffline();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'user', user: 'user-1' });
    await offline.rememberForOffline(RECIPE);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'remember', path: RECIPE });
  });

  it('clearing never throws and never hangs sign-out', async () => {
    vi.useFakeTimers();
    serviceWorker.getRegistrations.mockReturnValueOnce(new Promise(() => {}));
    const offline = await import('@/lib/offline/client');
    const clearing = offline.clearOfflineData();
    await vi.advanceTimersByTimeAsync(2000);
    await expect(clearing).resolves.toBeUndefined();
    vi.useRealTimers();

    serviceWorker.getRegistrations.mockRejectedValueOnce(new Error('denied'));
    await expect(offline.clearOfflineData()).resolves.toBeUndefined();
  });

  it('does nothing where service workers and caches do not exist', async () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('caches', undefined);
    const offline = await import('@/lib/offline/client');
    await offline.startOffline('user-1');
    await offline.rememberForOffline(RECIPE);
    await expect(offline.clearOfflineData()).resolves.toBeUndefined();
  });
});
