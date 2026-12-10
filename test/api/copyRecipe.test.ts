import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbookMembers, cookbooks, cookLogs, photos, recipes } from '@/db/schema';
import type { RecipeInput } from '@/lib/recipes/types';
import { setupTestDb, testDb } from '../db';
import { addMember, seedCookbook, seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
// An in-memory store: a test sees which files exist, and can act during a copy.
const storage = vi.hoisted(() => ({
  files: new Map<string, string>(),
  put: vi.fn(),
  copy: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('@/lib/photos/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/photos/storage')>()),
  getPhotoStorage: () => storage,
}));
// The real decision, wrapped so a test can act between the check and the write.
vi.mock('@/lib/access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/access')>();
  return { ...actual, authorizeCookbook: vi.fn(actual.authorizeCookbook) };
});

const access = await import('@/lib/access');
const { copyRecipeAction, deleteRecipeAction } = await import('@/app/(app)/recipes/actions');
const { createRecipe } = await import('@/lib/recipes/data');
const { copyTargets } = await import('@/lib/cookbooks');
const { buildSearchText } = await import('@/lib/recipes/search');
const { recipeInputSchema } = await import('@/lib/recipes/types');
const rateLimits = await import('@/lib/rateLimit');
const { USER_PHOTO_QUOTA_BYTES } = await import('@/lib/photos/data');

const STORE = 'https://store.test/';
const realCopy = async (fromUrl: string, key: string) => {
  const body = storage.files.get(fromUrl.slice(STORE.length));
  if (body === undefined) throw new Error('no such file');
  storage.files.set(key, body);
  return { url: `${STORE}${key}` };
};

setupTestDb();

const borscht: RecipeInput = {
  title: 'Borscht',
  description: 'Grandma’s',
  servings: '6',
  prepMinutes: '20',
  cookMinutes: '90',
  ingredients: [
    { kind: 'section', id: 's1', title: 'Soup' },
    { kind: 'item', id: 'i1', quantity: '1½', unit: null, name: 'beets', note: 'grated' },
  ],
  steps: [{ kind: 'step', id: 't1', text: 'Simmer.' }],
  notes: 'Better the next day',
  sourceUrl: 'https://example.com/borscht',
  tags: ['Soup', 'winter'],
};

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function seedRecipe(cookbookId: string, by: string) {
  return createRecipe(testDb(), cookbookId, by, recipeInputSchema.parse(borscht));
}

async function recipesIn(cookbookId: string) {
  return testDb().select().from(recipes).where(eq(recipes.cookbookId, cookbookId));
}

/** The copy's id from the action's redirect to it. */
async function copiedId(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (e: Error) => e
  );
  const match = /^REDIRECT \/recipes\/(.+)$/.exec(error?.message ?? '');
  if (!match) throw new Error(`expected a redirect to the copy, got ${String(error)}`);
  return match[1];
}

beforeEach(() => {
  currentUser.mockReset();
  vi.mocked(access.authorizeCookbook).mockClear();
  storage.files.clear();
  storage.copy.mockReset().mockImplementation(realCopy);
  storage.remove.mockReset().mockImplementation(async (urls: string[]) => {
    for (const url of urls) storage.files.delete(url.slice(STORE.length));
  });
});

/** A stored photo file and its row, on a recipe or a log entry (or unattached). */
async function seedPhoto(
  ownerId: string,
  on: { recipeId?: string; cookLogId?: string },
  { position = 0, bytes = 100 }: { position?: number; bytes?: number } = {}
) {
  const body = `photo-${position}`;
  const key = `uploads/${ownerId}/${crypto.randomUUID()}.webp`;
  storage.files.set(key, body);
  const [row] = await testDb()
    .insert(photos)
    .values({
      ownerId,
      ...on,
      position,
      storageKey: key,
      url: `${STORE}${key}`,
      width: 40 + position,
      height: 30,
      bytes,
    })
    .returning();
  return row;
}

async function photosOn(recipeId: string) {
  return testDb()
    .select()
    .from(photos)
    .where(eq(photos.recipeId, recipeId))
    .orderBy(photos.position);
}

/** Files in the store under this person's keys. */
function filesOf(userId: string): string[] {
  return [...storage.files.keys()].filter((key) => key.startsWith(`uploads/${userId}/`));
}

describe('copyRecipeAction, source side', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'lets a source %s copy into their own cookbook and opens the copy',
    async (who) => {
      const family = await seedFamily();
      const source = await seedRecipe(family.cookbookId, family.owner);
      const mine = await seedCookbook(family[who], 'Mine');
      signedInAs(family[who]);

      const id = await copiedId(copyRecipeAction(source.id, mine));
      const [copy] = await recipesIn(mine);
      expect(copy.id).toBe(id);
      expect(copy.id).not.toBe(source.id);
      expect(copy.createdBy).toBe(family[who]);
    }
  );

  it('answers a stranger exactly like a missing recipe, and copies nothing', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const theirs = await seedCookbook(family.stranger, 'Theirs');
    signedInAs(family.stranger);

    const forStranger = await copyRecipeAction(source.id, theirs);
    const forMissing = await copyRecipeAction('nope', theirs);
    expect(forStranger).toEqual(forMissing);
    expect(forStranger.error).toMatch(/isn't available any more/);
    expect(await recipesIn(theirs)).toEqual([]);
  });

  it('sends someone signed out to sign in', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(null);
    await expect(copyRecipeAction(source.id, family.cookbookId)).rejects.toThrow(
      'REDIRECT /sign-in'
    );
  });
});

describe('copyRecipeAction, target side', () => {
  async function seedTarget() {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const tara = await seedUser('Tara Target');
    const target = await seedCookbook(tara, 'Tara’s');
    // The viewer of the source copies; their role in the target varies.
    signedInAs(family.viewer);
    return { family, source, target, copier: family.viewer };
  }

  it('lets the target’s owner copy into it', async () => {
    const { family, source } = await seedTarget();
    const own = await seedCookbook(family.viewer, 'Vera’s');
    await copiedId(copyRecipeAction(source.id, own));
    expect(await recipesIn(own)).toHaveLength(1);
  });

  it('lets an editor of the target copy into it', async () => {
    const { source, target, copier } = await seedTarget();
    await addMember(target, copier, 'editor');
    await copiedId(copyRecipeAction(source.id, target));
    expect(await recipesIn(target)).toHaveLength(1);
  });

  it('refuses a viewer of the target', async () => {
    const { source, target, copier } = await seedTarget();
    await addMember(target, copier, 'viewer');
    const result = await copyRecipeAction(source.id, target);
    expect(result.error).toMatch(/only copy into a cookbook you can add recipes to/);
    expect(await recipesIn(target)).toEqual([]);
  });

  it('answers a target the copier can’t open exactly like a missing one', async () => {
    const { source, target } = await seedTarget();
    const forStranger = await copyRecipeAction(source.id, target);
    const forMissing = await copyRecipeAction(source.id, 'nope');
    expect(forStranger).toEqual(forMissing);
    expect(forStranger.error).toMatch(/That cookbook isn't available any more/);
    expect(await recipesIn(target)).toEqual([]);
  });

  it('refuses copying into the cookbook the recipe is already in', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family.owner);
    expect((await copyRecipeAction(source.id, family.cookbookId)).error).toMatch(/already in/);
    expect(await recipesIn(family.cookbookId)).toHaveLength(1);
  });

  it('checks the source before the target, so a hidden recipe says nothing about the target', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family.stranger);
    const result = await copyRecipeAction(source.id, family.cookbookId);
    expect(result.error).toMatch(/This recipe isn't available any more/);
    expect(access.authorizeCookbook).not.toHaveBeenCalled();
  });
});

describe('copyRecipeAction, what is copied', () => {
  it('copies the content into an independent recipe, without the cook log', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const [log] = await testDb()
      .insert(cookLogs)
      .values({ recipeId: source.id, userId: family.owner, cookedOn: '2026-12-01', rating: 5 })
      .returning();
    // A log entry's photo stays with the original, like the entry.
    await seedPhoto(family.owner, { cookLogId: log.id });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);

    const id = await copiedId(copyRecipeAction(source.id, mine));
    const [copy] = await testDb().select().from(recipes).where(eq(recipes.id, id));
    expect(copy).toMatchObject({
      cookbookId: mine,
      title: 'Borscht',
      description: 'Grandma’s',
      servings: 6,
      prepMinutes: 20,
      cookMinutes: 90,
      ingredients: source.ingredients,
      steps: source.steps,
      notes: 'Better the next day',
      sourceUrl: 'https://example.com/borscht',
      tags: ['soup', 'winter'],
      createdBy: family.viewer,
    });
    expect(copy.searchText).toBe(buildSearchText(copy));
    expect(copy.searchText).toContain('beets');
    expect(await photosOn(id)).toEqual([]);
    expect(storage.copy).not.toHaveBeenCalled();
    expect(await testDb().select().from(cookLogs).where(eq(cookLogs.recipeId, id))).toEqual([]);

    // Independent: deleting the original leaves the copy.
    await testDb().delete(recipes).where(eq(recipes.id, source.id));
    expect(await recipesIn(mine)).toHaveLength(1);
  });

  it('copies the photos as new files and rows of the copier’s own, in order', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const cover = await seedPhoto(family.owner, { recipeId: source.id }, { position: 0 });
    // A photo another member added: its copy is the copier's all the same.
    const second = await seedPhoto(family.editor, { recipeId: source.id }, { position: 1 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);

    const id = await copiedId(copyRecipeAction(source.id, mine));
    const copies = await photosOn(id);
    expect(copies.map((p) => [p.position, p.width, p.height, p.bytes])).toEqual([
      [0, cover.width, 30, 100],
      [1, second.width, 30, 100],
    ]);
    for (const [i, copied] of copies.entries()) {
      expect(copied.ownerId).toBe(family.viewer);
      expect(copied.cookLogId).toBeNull();
      expect(copied.storageKey).toMatch(
        new RegExp(`^uploads/${family.viewer}/[a-f0-9-]{36}\\.webp$`)
      );
      expect(copied.url).toBe(`${STORE}${copied.storageKey}`);
      expect(storage.files.get(copied.storageKey)).toBe(`photo-${i}`);
    }
    // The originals are untouched; no row or file is shared.
    expect((await photosOn(source.id)).map((p) => p.id)).toEqual([cover.id, second.id]);
    expect(filesOf(family.viewer).sort()).toEqual(copies.map((p) => p.storageKey).sort());

    // Deleting the original frees only the original's files.
    signedInAs(family.owner);
    await expect(deleteRecipeAction(source.id)).rejects.toThrow(/REDIRECT/);
    expect(storage.files.has(cover.storageKey)).toBe(false);
    expect(storage.files.has(second.storageKey)).toBe(false);
    expect(await photosOn(id)).toHaveLength(2);
    expect(filesOf(family.viewer)).toHaveLength(2);
  });

  it('copies no photo for someone who can’t open the recipe', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id });
    const theirs = await seedCookbook(family.stranger, 'Theirs');
    signedInAs(family.stranger);

    const result = await copyRecipeAction(source.id, theirs);
    expect(result.error).toMatch(/This recipe isn't available any more/);
    expect(storage.copy).not.toHaveBeenCalled();
    expect(filesOf(family.stranger)).toEqual([]);
  });
});

describe('copyRecipeAction, photo limits', () => {
  it('refuses a copy whose photos would pass the copier’s quota, and copies nothing', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id }, { bytes: 2_000 });
    await seedPhoto(family.viewer, {}, { bytes: USER_PHOTO_QUOTA_BYTES - 1_000 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/won’t fit in your photo space/);
    expect(await recipesIn(mine)).toEqual([]);
    expect(storage.copy).not.toHaveBeenCalled();
  });

  it('counts the copier’s photos, not the source owner’s', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id }, { bytes: USER_PHOTO_QUOTA_BYTES - 10 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);

    const id = await copiedId(copyRecipeAction(source.id, mine));
    expect(await photosOn(id)).toHaveLength(1);
  });

  it('counts each photo as an upload, and refuses the copy past the limit', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    for (const position of [0, 1, 2]) {
      await seedPhoto(family.owner, { recipeId: source.id }, { position });
    }
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    let left = 2;
    const limit = vi.fn(async () => ({ success: left-- > 0, reset: Date.now() + 60_000 }));
    rateLimits.__setLimiters({ upload: { limit } });
    try {
      const result = await copyRecipeAction(source.id, mine);
      expect(result.error).toMatch(/That’s a lot of photos at once\. Try again/);
      expect(limit).toHaveBeenCalledTimes(3);
      expect(limit).toHaveBeenCalledWith(rateLimits.storedKey(rateLimits.userKey(family.viewer)));
      expect(await recipesIn(mine)).toEqual([]);
      expect(storage.copy).not.toHaveBeenCalled();
    } finally {
      rateLimits.__setLimiters(null);
    }
  });

  it('spends no upload allowance on a recipe without photos', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    const limit = vi.fn(async () => ({ success: false, reset: Date.now() + 60_000 }));
    rateLimits.__setLimiters({ upload: { limit } });
    try {
      await copiedId(copyRecipeAction(source.id, mine));
      expect(limit).not.toHaveBeenCalled();
    } finally {
      rateLimits.__setLimiters(null);
    }
  });
});

describe('copyRecipeAction, photo files', () => {
  it('refuses the copy and frees the files already made when one won’t copy', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id }, { position: 0 });
    await seedPhoto(family.owner, { recipeId: source.id }, { position: 1 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    storage.copy.mockImplementationOnce(realCopy).mockRejectedValueOnce(new Error('store down'));

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/The photos couldn’t be copied/);
    expect(storage.copy).toHaveBeenCalledTimes(2);
    expect(await recipesIn(mine)).toEqual([]);
    expect(filesOf(family.viewer)).toEqual([]);
    expect(filesOf(family.owner)).toHaveLength(2);
  });

  // The files are made before the transaction, so one that
  // rolls back must not leave them in the store with no row pointing at them.
  it('frees the copied files when the copier loses the target while they copy', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id });
    const target = await seedCookbook(await seedUser('Tara Target'), 'Tara’s');
    await addMember(target, family.viewer, 'editor');
    signedInAs(family.viewer);
    storage.copy.mockImplementationOnce(async (fromUrl: string, key: string) => {
      await testDb()
        .delete(cookbookMembers)
        .where(
          and(eq(cookbookMembers.cookbookId, target), eq(cookbookMembers.userId, family.viewer))
        );
      return realCopy(fromUrl, key);
    });

    const result = await copyRecipeAction(source.id, target);
    expect(result.error).toMatch(/That cookbook isn't available any more/);
    expect(storage.copy).toHaveBeenCalledTimes(1);
    expect(await recipesIn(target)).toEqual([]);
    expect(filesOf(family.viewer)).toEqual([]);
    expect(await testDb().select().from(photos).where(eq(photos.ownerId, family.viewer))).toEqual(
      []
    );
  });

  it('frees the copied files when the target is deleted while they copy', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    storage.copy.mockImplementationOnce(async (fromUrl: string, key: string) => {
      await testDb().delete(cookbooks).where(eq(cookbooks.id, mine));
      return realCopy(fromUrl, key);
    });

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/That cookbook isn't available any more/);
    expect(filesOf(family.viewer)).toEqual([]);
  });

  // An upload committed after the first quota check: the re-check in the
  // transaction, with the copy's rows in, refuses the copy.
  it('re-checks the quota in the transaction and frees the files when it is passed', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id }, { bytes: 2_000 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    let upload: Awaited<ReturnType<typeof seedPhoto>> | undefined;
    storage.copy.mockImplementationOnce(async (fromUrl: string, key: string) => {
      upload = await seedPhoto(family.viewer, {}, { bytes: USER_PHOTO_QUOTA_BYTES - 1_000 });
      return realCopy(fromUrl, key);
    });

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/won’t fit in your photo space/);
    expect(await recipesIn(mine)).toEqual([]);
    expect(filesOf(family.viewer)).toEqual([upload!.storageKey]);
    const rows = await testDb().select().from(photos).where(eq(photos.ownerId, family.viewer));
    expect(rows.map((row) => row.id)).toEqual([upload!.id]);
  });

  it('keeps no photo taken off the source while the files copied, and frees its copy', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id }, { position: 0 });
    const dropped = await seedPhoto(family.owner, { recipeId: source.id }, { position: 1 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    storage.copy.mockImplementationOnce(realCopy).mockImplementationOnce(async (fromUrl, key) => {
      const copied = await realCopy(fromUrl as string, key as string);
      await testDb().delete(photos).where(eq(photos.id, dropped.id));
      return copied;
    });

    const id = await copiedId(copyRecipeAction(source.id, mine));
    const copies = await photosOn(id);
    expect(copies.map((p) => p.position)).toEqual([0]);
    expect(storage.files.get(copies[0].storageKey)).toBe('photo-0');
    expect(filesOf(family.viewer)).toEqual([copies[0].storageKey]);
  });

  it('records the photos in the source’s order at the write, so the cover matches', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const a = await seedPhoto(family.owner, { recipeId: source.id }, { position: 0 });
    const b = await seedPhoto(family.owner, { recipeId: source.id }, { position: 1 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    // An editor makes B the cover while the files copy.
    storage.copy.mockImplementationOnce(async (fromUrl: string, key: string) => {
      await testDb().update(photos).set({ position: 2 }).where(eq(photos.id, a.id));
      await testDb().update(photos).set({ position: 0 }).where(eq(photos.id, b.id));
      return realCopy(fromUrl, key);
    });

    const id = await copiedId(copyRecipeAction(source.id, mine));
    const copies = await photosOn(id);
    expect(copies.map((p) => [p.position, storage.files.get(p.storageKey)])).toEqual([
      [0, 'photo-1'],
      [1, 'photo-0'],
    ]);
  });

  it('answers a source deleted while its files copy like a missing recipe', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await seedPhoto(family.owner, { recipeId: source.id }, { position: 0 });
    await seedPhoto(family.owner, { recipeId: source.id }, { position: 1 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    // The first file copies; then the recipe goes and its files are freed.
    storage.copy.mockImplementationOnce(async (fromUrl: string, key: string) => {
      const copied = await realCopy(fromUrl, key);
      await testDb().delete(recipes).where(eq(recipes.id, source.id));
      storage.files.clear();
      storage.files.set(key, 'photo-0');
      return copied;
    });

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/This recipe isn't available any more/);
    expect(await recipesIn(mine)).toEqual([]);
    expect(filesOf(family.viewer)).toEqual([]);
  });
});

describe('copyRecipeAction, races', () => {
  // regression: a role taken away between the check and the write must not
  // leave a copy behind; the action re-checks after the write in its transaction.
  it('rolls the copy back when the copier loses the target between check and write', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const target = await seedCookbook(await seedUser('Tara Target'), 'Tara’s');
    await addMember(target, family.viewer, 'editor');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb()
        .delete(cookbookMembers)
        .where(
          and(eq(cookbookMembers.cookbookId, target), eq(cookbookMembers.userId, family.viewer))
        );
      return answer;
    });

    const result = await copyRecipeAction(source.id, target);
    expect(result.error).toMatch(/That cookbook isn't available any more/);
    expect(await recipesIn(target)).toEqual([]);
  });

  // regression: the source was read once before the transaction, so a recipe
  // deleted, or edited, in between was copied from the stale row.
  it('copies nothing when the source is deleted between check and write', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb().delete(recipes).where(eq(recipes.id, source.id));
      return answer;
    });

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/This recipe isn't available any more/);
    expect(await recipesIn(mine)).toEqual([]);
  });

  it('copies what the source holds at the write, not at the first check', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb()
        .update(recipes)
        .set({ title: 'Green borscht' })
        .where(eq(recipes.id, source.id));
      return answer;
    });

    await copiedId(copyRecipeAction(source.id, mine));
    const [copy] = await recipesIn(mine);
    expect(copy.title).toBe('Green borscht');
  });

  it('answers a malformed recipe id like a missing recipe', async () => {
    const family = await seedFamily();
    signedInAs(family.owner);
    const result = await copyRecipeAction({} as unknown as string, family.cookbookId);
    expect(result.error).toMatch(/This recipe isn't available any more/);
  });

  it('answers a target deleted between check and write like a missing one', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb().delete(cookbooks).where(eq(cookbooks.id, mine));
      return answer;
    });

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/That cookbook isn't available any more/);
    expect(await testDb().select().from(recipes)).toHaveLength(1);
  });
});

describe('copyTargets', () => {
  it('lists only other cookbooks the person can add recipes to, their own first', async () => {
    const family = await seedFamily();
    const mine = await seedCookbook(family.viewer, 'Mine');
    const tara = await seedUser('Tara Target');
    const edits = await seedCookbook(tara, 'Edits here');
    const views = await seedCookbook(tara, 'Views here');
    await addMember(edits, family.viewer, 'editor');
    await addMember(views, family.viewer, 'viewer');

    expect(await copyTargets(testDb(), family.viewer, family.cookbookId)).toEqual([
      { id: mine, name: 'Mine', ownerName: null },
      { id: edits, name: 'Edits here', ownerName: 'Tara Target' },
    ]);
    // The source cookbook itself is left out even for its owner.
    expect(await copyTargets(testDb(), family.owner, family.cookbookId)).toEqual([]);
    expect(await copyTargets(testDb(), family.stranger, family.cookbookId)).toEqual([]);
  });
});
