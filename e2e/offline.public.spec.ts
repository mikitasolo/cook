import type { Page } from '@playwright/test';
import { signIn, uniqueEmail } from './auth';
import { expect, test } from './fixtures';

/** Paths in a Cook cache, read in the page (the worker writes them). */
function cachedPaths(page: Page, cache: string) {
  return page.evaluate(async (name) => {
    if (!(await caches.has(name))) return [];
    const keys = await (await caches.open(name)).keys();
    return keys.map((request) => new URL(request.url).pathname);
  }, cache);
}

function cookCaches(page: Page) {
  return page.evaluate(async () => (await caches.keys()).filter((n) => n.startsWith('cook-')));
}

test('a recipe you opened reads offline, and signing out wipes it (COOK-23)', async ({
  page,
  context,
  consoleErrors,
}) => {
  // Offline, the cached page's link prefetches (RSC requests) fail, and the
  // browser logs each one; nothing else may fail.
  consoleErrors.allow(
    /^Failed to load resource: net::ERR_INTERNET_DISCONNECTED \(.+\?_rsc=[^)]+\)$/
  );

  await signIn(page, uniqueEmail('offline'), 'Olga');
  await page.getByRole('link', { name: 'My cookbook' }).click();
  await page.getByRole('link', { name: 'Add recipe' }).click();
  await page.getByRole('textbox', { name: 'Recipe name' }).fill('Borscht');
  await page.getByRole('textbox', { name: 'Ingredient 1', exact: true }).fill('3 beets');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Borscht' })).toBeVisible();
  const recipePath = new URL(page.url()).pathname;

  // The worker keeps the recipe the person opened, and the offline page; nothing else.
  await expect.poll(() => cachedPaths(page, 'cook-recipes-v1')).toEqual([recipePath]);
  await expect.poll(() => cachedPaths(page, 'cook-meta-v1')).toContain('/offline');

  await context.setOffline(true);
  await page.goto(recipePath);
  await expect(page.getByRole('heading', { level: 1, name: 'Borscht' })).toBeVisible();
  await expect(page.getByText('3 beets')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'You’re offline' })).toBeVisible();

  // A page that wasn't kept: the offline page, listing what was.
  await page.goto('/');
  await expect(page).toHaveURL(/\/offline\?from=%2F$/);
  await expect(page.getByRole('heading', { level: 1, name: 'You’re offline' })).toBeVisible();
  await page.getByRole('link', { name: 'Borscht' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Borscht' })).toBeVisible();

  await context.setOffline(false);
  await page.goto(recipePath);
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect.poll(() => cookCaches(page)).toEqual([]);
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)
    )
    .toBe(0);

  // Signed out and offline: the recipe is gone from this device.
  await context.setOffline(true);
  await expect(page.goto(recipePath)).rejects.toThrow();
});
