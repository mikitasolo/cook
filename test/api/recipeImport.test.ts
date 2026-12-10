import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recipes } from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { seedFamily } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
// No network in tests: the page fetch is replaced; its guard has its own unit tests.
const fetchRecipePage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/recipeImport/fetchPage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/recipeImport/fetchPage')>()),
  fetchRecipePage,
}));

const { importRecipeAction } = await import('@/app/(app)/recipes/importActions');
const { PageFetchError } = await import('@/lib/recipeImport/fetchPage');
const rateLimits = await import('@/lib/rateLimit');

setupTestDb();

const URL_ = 'https://blog.example/borscht?ref=someone@example.com';
const html = readFileSync(new URL('../fixtures/recipeImport/graph.html', import.meta.url), 'utf8');

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

let info: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  currentUser.mockReset();
  fetchRecipePage.mockReset();
  fetchRecipePage.mockResolvedValue({ html, url: new URL('https://blog.example/borscht') });
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  info.mockRestore();
  rateLimits.__setLimiters(null);
});

describe('importRecipeAction', () => {
  it.each(['owner', 'editor'] as const)(
    'lets an %s import a recipe into the form, saving nothing',
    async (who) => {
      const family = await seedFamily();
      signedInAs(family[who]);
      const result = await importRecipeAction(family.cookbookId, URL_);
      expect(result).toMatchObject({
        ok: true,
        shortened: false,
        host: 'blog.example',
        recipe: { title: "Grandma's borscht", servings: '6', cookMinutes: '90' },
      });
      expect(fetchRecipePage).toHaveBeenCalledWith(URL_);
      expect(await testDb().select().from(recipes)).toEqual([]);
    }
  );

  it('refuses a viewer without fetching anything', async () => {
    const { viewer, cookbookId } = await seedFamily();
    signedInAs(viewer);
    expect(await importRecipeAction(cookbookId, URL_)).toEqual({
      ok: false,
      error: 'Only the owner and editors of this cookbook can add recipes.',
    });
    expect(fetchRecipePage).not.toHaveBeenCalled();
  });

  it('answers a stranger and a missing cookbook the same, without fetching anything', async () => {
    const { stranger, cookbookId } = await seedFamily();
    signedInAs(stranger);
    const forStranger = await importRecipeAction(cookbookId, URL_);
    const forMissing = await importRecipeAction(crypto.randomUUID(), URL_);
    expect(forStranger).toEqual({ ok: false, error: "This cookbook isn't available any more." });
    expect(forMissing).toEqual(forStranger);
    expect(fetchRecipePage).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in', async () => {
    const { cookbookId } = await seedFamily();
    signedInAs(null);
    await expect(importRecipeAction(cookbookId, URL_)).rejects.toThrow('REDIRECT /sign-in');
    expect(fetchRecipePage).not.toHaveBeenCalled();
  });

  it.each([
    ['http://blog.example/borscht', /starting with https/],
    ['https://169.254.169.254/latest/meta-data/', /can’t be imported/],
    ['https://localhost/', /can’t be imported/],
    [42 as unknown as string, /starting with https/],
  ])('refuses %s before fetching', async (url, message) => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    const result = await importRecipeAction(cookbookId, url);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(message);
    expect(fetchRecipePage).not.toHaveBeenCalled();
  });

  it('says so when the page has no recipe', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    fetchRecipePage.mockResolvedValue({ html: '<html></html>', url: new URL(URL_) });
    const result = await importRecipeAction(cookbookId, URL_);
    expect(!result.ok && result.error).toMatch(/Couldn’t find a recipe/);
  });

  it.each([
    ['blocked', /can’t be imported/],
    ['timeout', /too long/],
    ['not-html', /isn’t a web page/],
    ['too-large', /too big/],
    ['unreachable', /Couldn’t open that page/],
  ] as const)('turns a %s fetch into a message', async (kind, message) => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    fetchRecipePage.mockRejectedValue(new PageFetchError(kind));
    const result = await importRecipeAction(cookbookId, URL_);
    expect(!result.ok && result.error).toMatch(message);
  });

  it('logs the host and outcome, never the URL', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    await importRecipeAction(cookbookId, URL_);
    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0][0]);
    expect(JSON.parse(line)).toEqual({
      event: 'recipe_import',
      host: 'blog.example',
      outcome: 'imported',
    });
    expect(line).not.toContain('someone@example.com');
    expect(line).not.toContain('/borscht');
  });

  it('limits imports per person, before fetching', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    const limit = vi.fn(async () => ({ success: false, reset: Date.now() + 60_000 }));
    rateLimits.__setLimiters({ recipeImport: { limit } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const result = await importRecipeAction(cookbookId, URL_);
      expect(!result.ok && result.error).toBe('That’s a lot of imports. Try again in 1 minute.');
      expect(limit).toHaveBeenCalledWith(rateLimits.storedKey(rateLimits.userKey(owner)));
      expect(fetchRecipePage).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('lets imports through when the rate-limit store fails (fail open)', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    const limit = vi.fn(async () => {
      throw new Error('redis down');
    });
    rateLimits.__setLimiters({ recipeImport: { limit } });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await importRecipeAction(cookbookId, URL_)).ok).toBe(true);
    } finally {
      error.mockRestore();
    }
  });

  it('does not spend a stranger’s request on the rate limit', async () => {
    const { stranger, cookbookId } = await seedFamily();
    signedInAs(stranger);
    const limit = vi.fn(async () => ({ success: true, reset: 0 }));
    rateLimits.__setLimiters({ recipeImport: { limit } });
    await importRecipeAction(cookbookId, URL_);
    expect(limit).not.toHaveBeenCalled();
  });
});
