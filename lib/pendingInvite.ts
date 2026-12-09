/**
 * An invite token waiting for its holder to sign in, in this browser only
 * (localStorage, an hour at most): the magic link brings them back to /join,
 * which picks it up. Never sent anywhere but the join actions.
 */
const KEY = 'cook-pending-invite';
const MAX_AGE_MS = 60 * 60 * 1000;

export function savePendingInvite(token: string, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, at: now }));
  } catch {
    // Storage blocked: they'll need to open the link again after signing in.
  }
}

export function takePendingInvite(now = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { token, at } = JSON.parse(raw) as { token?: unknown; at?: unknown };
    if (typeof token !== 'string' || typeof at !== 'number' || now - at > MAX_AGE_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function clearPendingInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
