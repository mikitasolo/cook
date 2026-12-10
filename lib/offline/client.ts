import { CACHE_PREFIX } from './constants';

/**
 * The pages' side of offline recipes (COOK-23): register the service worker
 * (public/sw.js) for a signed-in person, ask it to keep a recipe they opened,
 * and wipe everything on sign-out. Browser only; every call is a no-op where
 * service workers or the Cache API don't exist.
 */

const WIPE_TIMEOUT_MS = 2000;

function hasServiceWorker() {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

// Who the worker was started for, and the registration, once it's registered
// and told; null before that and after a wipe.
let userId: string | null = null;
let lastUserId: string | null = null;
let started: Promise<boolean> | null = null;
let listening = false;

/** The worker in charge now: re-read every time, since a deploy replaces it. */
async function post(message: object) {
  const { active } = await navigator.serviceWorker.ready;
  active?.postMessage(message);
}

/**
 * Registers the worker and tells it who is signed in (it wipes another
 * person's recipes). A "remember" waits for this, so the worker always hears
 * who before what; a new worker taking over (a deploy) hears who again.
 */
export function startOffline(id: string): Promise<void> {
  if (!hasServiceWorker()) return Promise.resolve();
  userId = id;
  if (!listening) {
    listening = true;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (userId) void post({ type: 'user', user: userId }).catch(() => {});
    });
  }
  started = (async () => {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await post({ type: 'user', user: id });
    return true;
  })().catch(() => false);
  return started.then(() => {});
}

/** Starts the worker again for the last person, after a sign-out that didn't happen. */
export function resumeOffline(): Promise<void> {
  return lastUserId ? startOffline(lastUserId) : Promise.resolve();
}

/** Asks the worker to keep the page at `path`; it ignores anything but a recipe or its cook mode. */
export async function rememberForOffline(path: string): Promise<void> {
  if (!started || !(await started)) return;
  await post({ type: 'remember', path }).catch(() => {});
}

async function unregisterWorkers() {
  if (!hasServiceWorker()) return;
  // The worker wipes too, queued after any save it's still making, so a page
  // fetched just before sign-out can't land in the cache after this wipe.
  const registrations = await navigator.serviceWorker.getRegistrations();
  for (const r of registrations) r.active?.postMessage({ type: 'wipe' });
  await Promise.all(registrations.map((r) => r.unregister()));
}

async function deleteCaches() {
  if (typeof caches === 'undefined') return;
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX)).map((n) => caches.delete(n)));
}

/**
 * Deletes every recipe kept for offline and unregisters the worker: on
 * sign-out, and again on /sign-in (where account deletion and an ended session
 * land too). The two halves run apart, so the caches go even if the worker
 * can't be reached. Never throws, and gives up after two seconds so it can't
 * hold up signing out.
 */
export async function clearOfflineData(): Promise<void> {
  lastUserId = userId;
  userId = null;
  started = null;
  await Promise.race([
    Promise.allSettled([unregisterWorkers(), deleteCaches()]),
    new Promise<void>((resolve) => setTimeout(resolve, WIPE_TIMEOUT_MS)),
  ]);
}
