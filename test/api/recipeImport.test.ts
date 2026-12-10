import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { photos, recipes } from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { seedFamily } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
// No network in tests: the page fetch is replaced; its guard has its own unit tests.
const fetchRecipePage = vi.hoisted(() => vi.fn());
const fetchRecipeImage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/recipeImport/fetchPage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/recipeImport/fetchPage')>()),
  fetchRecipePage,
  fetchRecipeImage,
}));
const storage = vi.hoisted(() => ({ put: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/photos/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/photos/storage')>()),
  getPhotoStorage: () => storage,
}));

const { importRecipeAction } = await import('@/app/(app)/recipes/importActions');
const { PageFetchError } = await import('@/lib/recipeImport/fetchPage');
const rateLimits = await import('@/lib/rateLimit');
const photoData = await import('@/lib/photos/data');
const { storeUploadedPhoto } = await import('@/lib/photos/create');
const { createRecipeAction } = await import('@/app/(app)/recipes/actions');

setupTestDb();

const URL_ = 'https://blog.example/borscht?ref=someone@example.com';
const html = readFileSync(new URL('../fixtures/recipeImport/graph.html', import.meta.url), 'utf8');
/** The address graph.html lists as the recipe's `image`. */
const IMAGE_URL = 'https://blog.example/borscht.jpg';
const jpeg = await sharp({
  create: { width: 1200, height: 900, channels: 3, background: '#9b2d30' },
})
  .jpeg()
  .withMetadata({ exif: { IFD0: { Copyright: 'blog.example' } } })
  .toBuffer();

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

let info: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  currentUser.mockReset();
  fetchRecipePage.mockReset();
  fetchRecipePage.mockResolvedValue({ html, url: new URL('https://blog.example/borscht') });
  fetchRecipeImage.mockReset();
  fetchRecipeImage.mockResolvedValue({ bytes: jpeg, url: new URL(IMAGE_URL) });
  storage.put.mockReset().mockImplementation(async (key: string) => ({
    url: `https://store.test/${key}`,
  }));
  storage.remove.mockReset().mockResolvedValue(undefined);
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
    const lines = info.mock.calls.map((call: unknown[]) => String(call[0]));
    expect(lines.map((line: string) => JSON.parse(line))).toEqual([
      { event: 'recipe_import', host: 'blog.example', outcome: 'imported' },
      { event: 'recipe_import', host: 'blog.example', outcome: 'photo-imported' },
    ]);
    for (const line of lines) {
      expect(line).not.toContain('someone@example.com');
      expect(line).not.toContain('/borscht');
    }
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

describe('importRecipeAction: the page’s photo', () => {
  const PHOTO_FAILED = 'The page’s photo couldn’t be brought over. You can add one below.';

  async function importAsOwner() {
    const family = await seedFamily();
    signedInAs(family.owner);
    return { family, result: await importRecipeAction(family.cookbookId, URL_) };
  }

  it('re-hosts the photo as the importer’s own unattached upload, re-encoded', async () => {
    const { family, result } = await importAsOwner();
    expect(fetchRecipeImage).toHaveBeenCalledWith(IMAGE_URL);
    expect(result).toMatchObject({
      ok: true,
      photoNote: null,
      photo: { width: 1200, height: 900 },
    });
    const photo = result.ok ? result.photo : null;
    // Served from our store, never the site's address.
    expect(photo?.url).toMatch(/^https:\/\/store\.test\/uploads\//);
    expect(JSON.stringify(result)).not.toContain('borscht.jpg');

    const rows = await testDb().select().from(photos);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: photo?.id, ownerId: family.owner, recipeId: null });

    const [, stored, type] = storage.put.mock.calls[0];
    expect(type).toBe('image/webp');
    const meta = await sharp(stored as Buffer).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    // No recipe yet: the person saves the form.
    expect(await testDb().select().from(recipes)).toEqual([]);
  });

  it('lets the importer save the recipe with the photo, attached by id', async () => {
    const { family, result } = await importAsOwner();
    if (!result.ok || !result.photo) throw new Error('expected a photo');
    await expect(
      createRecipeAction(family.cookbookId, { ...result.recipe, photos: [{ id: result.photo.id }] })
    ).rejects.toThrow(/REDIRECT \/recipes\//);
    const [recipe] = await testDb().select().from(recipes);
    expect((await photoData.recipePhotos(testDb(), recipe.id)).map((p) => p.id)).toEqual([
      result.photo.id,
    ]);
  });

  it('doesn’t let anyone else attach the imported photo', async () => {
    const { family, result } = await importAsOwner();
    if (!result.ok || !result.photo) throw new Error('expected a photo');
    signedInAs(family.editor);
    expect(
      await createRecipeAction(family.cookbookId, {
        ...result.recipe,
        photos: [{ id: result.photo.id }],
      })
    ).toEqual({ error: 'A photo couldn’t be added. Remove it and upload it again.' });
  });

  it('imports without a photo, and says nothing, when the page lists none', async () => {
    const family = await seedFamily();
    signedInAs(family.owner);
    const withoutImage = html.replace(/"image":\[[^\]]*\],?/, '');
    expect(withoutImage).not.toContain('borscht.jpg');
    fetchRecipePage.mockResolvedValue({
      html: withoutImage,
      url: new URL('https://blog.example/borscht'),
    });
    const result = await importRecipeAction(family.cookbookId, URL_);
    expect(result).toMatchObject({ ok: true, photo: null, photoNote: null });
    expect(fetchRecipeImage).not.toHaveBeenCalled();
  });

  it.each(['not-image', 'too-large', 'blocked', 'timeout', 'http'] as const)(
    'still imports the recipe when the photo fetch fails (%s), with a note',
    async (kind) => {
      fetchRecipeImage.mockRejectedValue(new PageFetchError(kind));
      const { result } = await importAsOwner();
      expect(result).toMatchObject({
        ok: true,
        recipe: { title: "Grandma's borscht" },
        photo: null,
        photoNote: PHOTO_FAILED,
      });
      expect(await testDb().select().from(photos)).toEqual([]);
      expect(storage.put).not.toHaveBeenCalled();
    }
  );

  it('still imports the recipe when the bytes aren’t a photo (an SVG served as JPEG)', async () => {
    fetchRecipeImage.mockResolvedValue({
      bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>'),
      url: new URL(IMAGE_URL),
    });
    const { result } = await importAsOwner();
    expect(result).toMatchObject({ ok: true, photo: null, photoNote: PHOTO_FAILED });
    expect(storage.put).not.toHaveBeenCalled();
    expect(await testDb().select().from(photos)).toEqual([]);
  });

  it('still imports the recipe when storing fails', async () => {
    storage.put.mockRejectedValue(new Error('store down'));
    const { result } = await importAsOwner();
    expect(result).toMatchObject({ ok: true, photo: null, photoNote: PHOTO_FAILED });
    expect(await testDb().select().from(photos)).toEqual([]);
  });

  it('frees the stored file when the account is gone by the time the photo is recorded', async () => {
    // An owner with no user row (deleted mid-upload, COOK-22): the insert fails
    // its foreign key after the file is stored.
    await expect(storeUploadedPhoto(testDb(), crypto.randomUUID(), jpeg)).resolves.toEqual({
      ok: false,
      reason: 'signed-out',
    });
    expect(storage.put).toHaveBeenCalledTimes(1);
    expect(storage.remove).toHaveBeenCalledWith([
      expect.stringMatching(/^https:\/\/store\.test\/uploads\//),
    ]);
  });

  it('counts against the photo quota: no photo past it, with its own note', async () => {
    const family = await seedFamily();
    await testDb()
      .insert(photos)
      .values({
        ownerId: family.owner,
        storageKey: `uploads/${family.owner}/x.webp`,
        url: 'https://store.test/x.webp',
        width: 1,
        height: 1,
        bytes: photoData.USER_PHOTO_QUOTA_BYTES,
      });
    signedInAs(family.owner);
    const result = await importRecipeAction(family.cookbookId, URL_);
    expect(result).toMatchObject({
      ok: true,
      photo: null,
      photoNote: 'The page’s photo wasn’t added: you’ve used all your photo space.',
    });
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('counts against the upload rate limit; when spent, no photo is fetched', async () => {
    const family = await seedFamily();
    signedInAs(family.owner);
    const limit = vi.fn(async () => ({ success: false, reset: Date.now() + 60_000 }));
    rateLimits.__setLimiters({ upload: { limit } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const result = await importRecipeAction(family.cookbookId, URL_);
      expect(result).toMatchObject({ ok: true, photo: null, photoNote: PHOTO_FAILED });
      expect(limit).toHaveBeenCalledWith(rateLimits.storedKey(rateLimits.userKey(family.owner)));
      expect(fetchRecipeImage).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('spends one upload, after the import’s own limit', async () => {
    const family = await seedFamily();
    signedInAs(family.owner);
    const order: string[] = [];
    const counting = (name: string) => ({
      limit: vi.fn(async () => {
        order.push(name);
        return { success: true, reset: 0 };
      }),
    });
    rateLimits.__setLimiters({
      recipeImport: counting('recipeImport'),
      upload: counting('upload'),
    });
    expect((await importRecipeAction(family.cookbookId, URL_)).ok).toBe(true);
    expect(order).toEqual(['recipeImport', 'upload']);
  });

  it('fetches no photo for a viewer, a stranger or a missing cookbook', async () => {
    const family = await seedFamily();
    for (const who of [family.viewer, family.stranger]) {
      signedInAs(who);
      expect((await importRecipeAction(family.cookbookId, URL_)).ok).toBe(false);
    }
    signedInAs(family.owner);
    expect((await importRecipeAction(crypto.randomUUID(), URL_)).ok).toBe(false);
    expect(fetchRecipeImage).not.toHaveBeenCalled();
    expect(await testDb().select().from(photos)).toEqual([]);
  });
});
