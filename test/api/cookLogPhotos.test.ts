import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookLogs, photos, recipes } from '@/db/schema';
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
const storage = vi.hoisted(() => ({ put: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/photos/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/photos/storage')>()),
  getPhotoStorage: () => storage,
}));

const { addCookLogAction, deleteCookLogAction, updateCookLogAction } =
  await import('@/app/(app)/recipes/cookLogActions');
const recipeActions = await import('@/app/(app)/recipes/actions');
const cookbookActions = await import('@/app/(app)/cookbooks/actions');
const release = await import('@/app/api/photos/[id]/route');
const { addCookLog, listCookLog } = await import('@/lib/cookLog/data');
const { getRecipeForUser } = await import('@/lib/recipes/data');
const data = await import('@/lib/photos/data');
const { isForeignKeyViolation } = await import('@/lib/dbErrors');

setupTestDb();

const GONE = { ok: false, error: "This isn't available any more." };
const NOT_YOURS = { ok: false, error: 'You can only change your own entries.' };
const PHOTO_GONE = {
  ok: false,
  error: 'A photo couldn’t be added. Remove it and upload it again.',
};
const entry = { cookedOn: '2026-12-01', rating: 4, notes: 'Crispy' };
const ROLES = ['owner', 'editor', 'viewer'] as const;

beforeEach(() => {
  currentUser.mockReset();
  storage.remove.mockReset().mockResolvedValue(undefined);
});

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

const urlOf = (id: string) => `https://store.test/uploads/${id}.webp`;

async function seedPhoto(
  ownerId: string,
  parent: { recipeId?: string; cookLogId?: string } = {},
  position = 0
) {
  const id = crypto.randomUUID();
  await testDb()
    .insert(photos)
    .values({
      id,
      ownerId,
      ...parent,
      position,
      storageKey: `uploads/${id}.webp`,
      url: urlOf(id),
      width: 10,
      height: 10,
      bytes: 100,
    });
  return id;
}

async function seedRecipe(cookbookId: string, createdBy: string) {
  const [row] = await testDb()
    .insert(recipes)
    .values({ cookbookId, createdBy, title: 'Plov' })
    .returning();
  return row.id;
}

async function photo(id: string) {
  const [row] = await testDb().select().from(photos).where(eq(photos.id, id));
  return row ?? null;
}

async function familyWithLog(author: (typeof ROLES)[number] = 'viewer') {
  const family = await seedFamily();
  const recipeId = await seedRecipe(family.cookbookId, family.owner);
  const log = await addCookLog(testDb(), { recipeId, userId: family[author], ...entry });
  return { ...family, recipeId, logId: log.id };
}

describe('attaching photos when logging a cook', () => {
  it.each(ROLES)('lets an %s attach their own uploads, in order', async (who) => {
    const family = await seedFamily();
    const recipeId = await seedRecipe(family.cookbookId, family.owner);
    const first = await seedPhoto(family[who]);
    const second = await seedPhoto(family[who]);
    signedInAs(family[who]);

    const result = await addCookLogAction(recipeId, {
      ...entry,
      photos: [{ id: second }, { id: first }],
    });

    expect(result).toEqual({ ok: true });
    const [log] = await testDb().select().from(cookLogs);
    expect(await photo(second)).toMatchObject({ cookLogId: log.id, recipeId: null, position: 0 });
    expect(await photo(first)).toMatchObject({ cookLogId: log.id, position: 1 });
  });

  it.each(['stranger', 'missing'] as const)(
    'answers a %s like a missing recipe, attaching nothing',
    async (who) => {
      const family = await seedFamily();
      const recipeId = await seedRecipe(family.cookbookId, family.owner);
      const upload = await seedPhoto(family.stranger);
      signedInAs(family.stranger);

      const target = who === 'missing' ? 'no-such-recipe' : recipeId;
      expect(await addCookLogAction(target, { ...entry, photos: [{ id: upload }] })).toEqual(GONE);
      expect(await photo(upload)).toMatchObject({ cookLogId: null, recipeId: null });
      expect(await testDb().select().from(cookLogs)).toEqual([]);
    }
  );

  it('refuses someone else’s upload, a recipe’s photo or another entry’s, logging nothing', async () => {
    const { owner, viewer, recipeId, logId } = await familyWithLog('owner');
    const othersUpload = await seedPhoto(owner);
    const recipePhoto = await seedPhoto(viewer, { recipeId });
    const otherEntryPhoto = await seedPhoto(viewer, { cookLogId: logId });
    signedInAs(viewer);

    for (const id of [othersUpload, recipePhoto, otherEntryPhoto]) {
      expect(await addCookLogAction(recipeId, { ...entry, photos: [{ id }] })).toEqual(PHOTO_GONE);
    }
    expect(await testDb().select().from(cookLogs)).toHaveLength(1);
    expect(await photo(othersUpload)).toMatchObject({ cookLogId: null, recipeId: null });
    expect(await photo(recipePhoto)).toMatchObject({ recipeId, cookLogId: null });
    expect(await photo(otherEntryPhoto)).toMatchObject({ cookLogId: logId });
  });

  it('refuses more than three photos with a field error', async () => {
    const { viewer, cookbookId, owner } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push({ id: await seedPhoto(viewer) });
    signedInAs(viewer);
    expect(await addCookLogAction(recipeId, { ...entry, photos: ids })).toMatchObject({
      ok: false,
      fieldErrors: { photos: 'At most 3 photos' },
    });
    expect(await testDb().select().from(cookLogs)).toEqual([]);
  });

  it('refuses the same photo twice', async () => {
    const { viewer, cookbookId, owner } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const id = await seedPhoto(viewer);
    signedInAs(viewer);
    expect(await addCookLogAction(recipeId, { ...entry, photos: [{ id }, { id }] })).toEqual(
      PHOTO_GONE
    );
  });
});

describe('changing an entry’s photos', () => {
  it('lets the entry’s author add, keep, reorder and drop photos, freeing dropped files after commit', async () => {
    const { viewer, logId } = await familyWithLog('viewer');
    const kept = await seedPhoto(viewer, { cookLogId: logId }, 0);
    const dropped = await seedPhoto(viewer, { cookLogId: logId }, 1);
    const added = await seedPhoto(viewer);
    signedInAs(viewer);

    const result = await updateCookLogAction(logId, {
      ...entry,
      photos: [{ id: added }, { id: kept }],
    });

    expect(result).toEqual({ ok: true });
    expect(await photo(added)).toMatchObject({ cookLogId: logId, position: 0 });
    expect(await photo(kept)).toMatchObject({ cookLogId: logId, position: 1 });
    expect(await photo(dropped)).toBeNull();
    expect(storage.remove).toHaveBeenCalledWith([urlOf(dropped)]);
  });

  // Who may attach: whoever may edit the entry (canChangeLog), i.e. its author.
  it.each(['owner', 'editor'] as const)(
    'refuses an %s who didn’t write the entry, touching nothing',
    async (who) => {
      const family = await familyWithLog('viewer');
      const existing = await seedPhoto(family.viewer, { cookLogId: family.logId });
      const upload = await seedPhoto(family[who]);
      signedInAs(family[who]);

      expect(
        await updateCookLogAction(family.logId, { ...entry, photos: [{ id: upload }] })
      ).toEqual(NOT_YOURS);
      expect(await photo(existing)).toMatchObject({ cookLogId: family.logId });
      expect(await photo(upload)).toMatchObject({ cookLogId: null });
      expect(storage.remove).not.toHaveBeenCalled();
    }
  );

  it.each(['stranger', 'missing'] as const)(
    'answers a %s like a missing entry, touching nothing',
    async (who) => {
      const family = await familyWithLog('viewer');
      const existing = await seedPhoto(family.viewer, { cookLogId: family.logId });
      const upload = await seedPhoto(family.stranger);
      signedInAs(family.stranger);

      const target = who === 'missing' ? 'no-such-entry' : family.logId;
      expect(await updateCookLogAction(target, { ...entry, photos: [{ id: upload }] })).toEqual(
        GONE
      );
      expect(await photo(existing)).toMatchObject({ cookLogId: family.logId });
      expect(await photo(upload)).toMatchObject({ cookLogId: null });
    }
  );

  it('rolls the whole edit back when a photo can’t be attached', async () => {
    const { owner, viewer, logId } = await familyWithLog('viewer');
    const existing = await seedPhoto(viewer, { cookLogId: logId });
    const othersUpload = await seedPhoto(owner);
    signedInAs(viewer);

    expect(
      await updateCookLogAction(logId, {
        ...entry,
        notes: 'Changed',
        photos: [{ id: othersUpload }],
      })
    ).toEqual(PHOTO_GONE);
    const [log] = await testDb().select().from(cookLogs);
    expect(log.notes).toBe('Crispy');
    expect(await photo(existing)).toMatchObject({ cookLogId: logId });
    expect(storage.remove).not.toHaveBeenCalled();
  });
});

describe('seeing an entry’s photos', () => {
  it.each(ROLES)('shows them to an %s who can open the cookbook', async (who) => {
    const family = await familyWithLog('viewer');
    const id = await seedPhoto(family.viewer, { cookLogId: family.logId });

    expect(await getRecipeForUser(testDb(), family[who], family.recipeId)).not.toBeNull();
    const [shown] = await listCookLog(testDb(), family.recipeId, family[who]);
    expect(shown.photos).toEqual([{ id, url: urlOf(id), width: 10, height: 10 }]);
  });

  it.each(['stranger', 'missing'] as const)(
    'gives a %s nothing to open: the recipe page is a 404',
    async (who) => {
      const family = await familyWithLog('viewer');
      await seedPhoto(family.viewer, { cookLogId: family.logId });
      const target = who === 'missing' ? 'no-such-recipe' : family.recipeId;
      expect(await getRecipeForUser(testDb(), family.stranger, target)).toBeNull();
    }
  );

  it('keeps each entry’s photos to itself', async () => {
    const family = await familyWithLog('viewer');
    const other = await addCookLog(testDb(), {
      recipeId: family.recipeId,
      userId: family.owner,
      ...entry,
      cookedOn: '2026-11-01',
    });
    const mine = await seedPhoto(family.viewer, { cookLogId: family.logId });
    const theirs = await seedPhoto(family.owner, { cookLogId: other.id });
    const entries = await listCookLog(testDb(), family.recipeId, family.viewer);
    expect(entries.map((e) => e.photos.map((p) => p.id))).toEqual([[mine], [theirs]]);
  });
});

describe('deleting frees log photos', () => {
  it.each([
    ['the author', 'viewer'],
    ['the cookbook’s owner', 'owner'],
  ] as const)('when %s deletes the entry', async (_label, who) => {
    const family = await familyWithLog('viewer');
    const id = await seedPhoto(family.viewer, { cookLogId: family.logId });
    signedInAs(family[who]);

    expect(await deleteCookLogAction(family.logId)).toEqual({ ok: true });
    expect(await photo(id)).toBeNull();
    expect(storage.remove).toHaveBeenCalledWith([urlOf(id)]);
  });

  it('keeps them when the delete is refused', async () => {
    const family = await familyWithLog('viewer');
    const id = await seedPhoto(family.viewer, { cookLogId: family.logId });
    signedInAs(family.editor);
    expect(await deleteCookLogAction(family.logId)).toEqual(NOT_YOURS);
    signedInAs(family.stranger);
    expect(await deleteCookLogAction(family.logId)).toEqual(GONE);
    expect(await photo(id)).not.toBeNull();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('with the recipe, alongside the recipe’s own photos', async () => {
    const family = await familyWithLog('viewer');
    const onRecipe = await seedPhoto(family.owner, { recipeId: family.recipeId });
    const onLog = await seedPhoto(family.viewer, { cookLogId: family.logId });
    signedInAs(family.owner);

    await expect(recipeActions.deleteRecipeAction(family.recipeId)).rejects.toThrow('REDIRECT');
    expect(storage.remove.mock.lastCall?.[0]).toEqual(
      expect.arrayContaining([urlOf(onRecipe), urlOf(onLog)])
    );
    expect(await testDb().select().from(photos)).toEqual([]);
  });

  it('with the cookbook', async () => {
    const family = await familyWithLog('viewer');
    const onLog = await seedPhoto(family.viewer, { cookLogId: family.logId });
    signedInAs(family.owner);

    const form = new FormData();
    form.set('cookbookId', family.cookbookId);
    form.set('confirmation', 'Family');
    await expect(cookbookActions.deleteCookbookAction({ error: null }, form)).rejects.toThrow(
      'REDIRECT /'
    );
    expect(storage.remove).toHaveBeenLastCalledWith([urlOf(onLog)]);
    expect(await testDb().select().from(photos)).toEqual([]);
  });
});

describe('a log photo stays on its entry', () => {
  // regression: "unattached" used to mean `recipe_id IS NULL`; with log photos
  // that would let a recipe save, the hand-back route or the sweep take a
  // photo that is on a log entry.
  it('can’t be moved onto a recipe by its uploader', async () => {
    const { editor, logId, recipeId } = await familyWithLog('editor');
    const id = await seedPhoto(editor, { cookLogId: logId });
    await expect(
      testDb().transaction((tx) =>
        data.setRecipePhotos(tx, { recipeId, actorId: editor, photoIds: [id] })
      )
    ).rejects.toBeInstanceOf(data.PhotoNotAttachable);
    expect(await photo(id)).toMatchObject({ cookLogId: logId, recipeId: null });
  });

  it('can’t be handed back as an unsaved upload', async () => {
    const { viewer, logId } = await familyWithLog('viewer');
    const id = await seedPhoto(viewer, { cookLogId: logId });
    signedInAs(viewer);
    const res = await release.DELETE(new Request(`http://test/api/photos/${id}`), {
      params: Promise.resolve({ id }),
    });
    expect(res.status).toBe(204);
    expect(await photo(id)).not.toBeNull();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('the database refuses a photo on both a recipe and an entry', async () => {
    const { viewer, logId, recipeId } = await familyWithLog('viewer');
    await expect(seedPhoto(viewer, { recipeId, cookLogId: logId })).rejects.toThrow();
  });

  it('the entry lock tells a save its entry was deleted meanwhile', async () => {
    const { viewer, logId } = await familyWithLog('viewer');
    expect(await testDb().transaction((tx) => data.lockCookLog(tx, logId))).toBe(true);
    await testDb().delete(cookLogs).where(eq(cookLogs.id, logId));
    expect(await testDb().transaction((tx) => data.lockCookLog(tx, logId))).toBe(false);
    signedInAs(viewer);
    expect(await updateCookLogAction(logId, entry)).toEqual(GONE);
  });

  // regression: a cook logged while its recipe was being deleted waited on the
  // delete's row lock, then failed on the foreign key with a raw error.
  it('a log add that loses a race with its recipe’s delete is recognised as gone', async () => {
    const { viewer } = await seedFamily();
    const failed = await addCookLog(testDb(), {
      recipeId: 'deleted-meanwhile',
      userId: viewer,
      ...entry,
    }).catch((error: unknown) => error);
    expect(isForeignKeyViolation(failed)).toBe(true);
    expect(isForeignKeyViolation(new Error('other'))).toBe(false);
    expect(isForeignKeyViolation(null)).toBe(false);
  });
});
