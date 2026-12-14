/**
 * The names the service worker (public/sw.js, plain JavaScript) and the pages
 * share. sw.js can't import this file, so it repeats them; test/unit/offlineSw.test.ts
 * runs sw.js against these values, so a mismatch fails there.
 */

/** Every cache Cook makes starts with this, so a wipe can find them all. */
export const CACHE_PREFIX = 'cook-';
/** The recipe pages the person opened, keyed by path. */
export const RECIPES_CACHE = 'cook-recipes-v1';
/** Saved-at time (ms since epoch) on each cached recipe page. */
export const SAVED_AT_HEADER = 'x-cook-saved-at';
/** The recipe's title (URI-encoded) on each cached recipe page. */
export const TITLE_HEADER = 'x-cook-title';
/** A saved recipe older than this is dropped, never served. */
export const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** A recipe page, or its cook mode: the only pages ever kept for offline. */
export const RECIPE_PATH =
  /^\/recipes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/cook)?$/;
/**
 * Set on the worker's own background fetch of a recipe page (the copy it
 * keeps), so the server can tell it from the person opening the page: that
 * fetch isn't someone reading, so it never marks the cookbook seen.
 */
export const BACKGROUND_SAVE_HEADER = 'x-cook-offline-save';
