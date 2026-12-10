import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { photos, recipes } from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
const storage = vi.hoisted(() => ({
  files: new Map<string, Buffer>(),
  put: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('@/lib/photos/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/photos/storage')>()),
  getPhotoStorage: () => storage,
}));

// The real decision, wrapped so a test can act between the check and the write.
vi.mock('@/lib/access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/access')>();
  return { ...actual, getCookbookAccess: vi.fn(actual.getCookbookAccess) };
});

const access = await import('@/lib/access');
const data = await import('@/lib/photos/data');
const rateLimits = await import('@/lib/rateLimit');
const upload = await import('@/app/api/photos/route');
const release = await import('@/app/api/photos/[id]/route');
const recipeActions = await import('@/app/(app)/recipes/actions');
const cookbookActions = await import('@/app/(app)/cookbooks/actions');

setupTestDb();

beforeEach(() => {
  currentUser.mockReset();
  storage.files.clear();
  storage.put.mockReset().mockImplementation(async (key: string, body: Buffer) => {
    storage.files.set(key, body);
    return { url: `https://store.test/${key}` };
  });
  storage.remove.mockReset().mockImplementation(async (urls: string[]) => {
    for (const url of urls) storage.files.delete(url.replace('https://store.test/', ''));
  });
});

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function jpeg() {
  return sharp({ create: { width: 800, height: 600, channels: 3, background: '#b5532a' } })
    .jpeg()
    .toBuffer();
}

function uploadRequest(body: Buffer, name = 'dish.jpg') {
  const form = new FormData();
  form.set('file', new File([new Uint8Array(body)], name, { type: 'image/jpeg' }));
  return new Request('http://test/api/photos', { method: 'POST', body: form });
}

async function seedPhoto(ownerId: string, recipeId: string | null = null, position = 0) {
  const id = crypto.randomUUID();
  await testDb()
    .insert(photos)
    .values({
      id,
      ownerId,
      recipeId,
      position,
      storageKey: `uploads/${ownerId}/${id}.webp`,
      url: `https://store.test/uploads/${ownerId}/${id}.webp`,
      width: 10,
      height: 10,
      bytes: 100,
    });
  return id;
}

async function seedRecipe(cookbookId: string, createdBy: string, title = 'Plov') {
  const [row] = await testDb().insert(recipes).values({ cookbookId, createdBy, title }).returning();
  return row.id;
}

const draft = {
  title: 'Plov',
  description: '',
  servings: '',
  prepMinutes: '',
  cookMinutes: '',
  ingredients: [],
  steps: [],
  notes: '',
  sourceUrl: '',
  tags: [],
};

describe('POST /api/photos', () => {
  it('limits uploads per person before reading the file', async () => {
    const { owner } = await seedFamily();
    signedInAs(owner);
    const limit = vi.fn(async () => ({ success: false, reset: Date.now() + 120_000 }));
    rateLimits.__setLimiters({ upload: { limit } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const res = await upload.POST(uploadRequest(await jpeg()));
      expect(res.status).toBe(429);
      expect(res.headers.get('Retry-After')).toMatch(/^1[12]\d$/);
      expect((await res.json()).error).toMatch(/a lot of photos/);
      expect(limit).toHaveBeenCalledWith(rateLimits.storedKey(rateLimits.userKey(owner)));
      expect(storage.put).not.toHaveBeenCalled();
    } finally {
      rateLimits.__setLimiters(null);
    }
  });

  it('stores a re-encoded photo, unattached, owned by the uploader', async () => {
    const { owner } = await seedFamily();
    signedInAs(owner);
    const res = await upload.POST(uploadRequest(await jpeg()));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      width: 800,
      height: 600,
      url: expect.stringMatching(/^https:\/\/store\.test\/uploads\//),
    });
    const [row] = await testDb().select().from(photos);
    expect(row).toMatchObject({ id: body.id, ownerId: owner, recipeId: null });
    expect(row.storageKey).toMatch(new RegExp(`^uploads/${owner}/[a-f0-9-]{36}\\.webp$`));
    expect((await sharp(storage.files.get(row.storageKey)!).metadata()).format).toBe('webp');
  });

  it('refuses the signed out, non-photos, and anything over the quota', async () => {
    signedInAs(null);
    expect((await upload.POST(uploadRequest(await jpeg()))).status).toBe(401);

    const { owner } = await seedFamily();
    signedInAs(owner);
    const svg = await upload.POST(
      uploadRequest(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'x.jpg')
    );
    expect(svg.status).toBe(400);
    expect((await svg.json()).error).toMatch(/isn’t a photo/);

    await testDb().insert(photos).values({
      ownerId: owner,
      storageKey: 'uploads/big',
      url: 'https://store.test/big',
      width: 1,
      height: 1,
      bytes: data.USER_PHOTO_QUOTA_BYTES,
    });
    expect((await upload.POST(uploadRequest(await jpeg()))).status).toBe(413);
    expect(storage.put).not.toHaveBeenCalled();
  });

  // regression: the file was stored before the row; when the account was
  // deleted mid-upload (COOK-22) the insert failed its foreign key and the
  // file stayed in the store with no row to ever free it.
  it('frees the stored file when the account is gone before the row is written', async () => {
    signedInAs('deleted-meanwhile');
    const res = await upload.POST(uploadRequest(await jpeg()));
    expect(res.status).toBe(401);
    expect(storage.put).toHaveBeenCalledOnce();
    const { url } = await storage.put.mock.results[0].value;
    expect(storage.remove).toHaveBeenCalledWith([url]);
    expect(await testDb().select().from(photos)).toEqual([]);
  });
});

describe('DELETE /api/photos/[id]', () => {
  it('hands back your own unattached upload, and nothing else, answering the same', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const mine = await seedPhoto(owner);
    const theirs = await seedPhoto(editor);
    const attached = await seedPhoto(owner, await seedRecipe(cookbookId, owner));
    signedInAs(owner);
    const del = (id: string) =>
      release.DELETE(new Request('http://test'), { params: Promise.resolve({ id }) });

    for (const id of [mine, theirs, attached, 'nope']) expect((await del(id)).status).toBe(204);
    const left = (await testDb().select().from(photos)).map((p) => p.id).sort();
    expect(left).toEqual([theirs, attached].sort());
    expect(storage.remove).toHaveBeenCalledTimes(1);
  });
});

describe('attaching photos on save', () => {
  it('attaches your uploads in order, the first as cover', async () => {
    const { editor, cookbookId } = await seedFamily();
    const a = await seedPhoto(editor);
    const b = await seedPhoto(editor);
    signedInAs(editor);
    await expect(
      recipeActions.createRecipeAction(cookbookId, { ...draft, photos: [{ id: b }, { id: a }] })
    ).rejects.toThrow(/REDIRECT \/recipes\//);
    const [recipe] = await testDb().select().from(recipes);
    expect((await data.recipePhotos(testDb(), recipe.id)).map((p) => p.id)).toEqual([b, a]);
    expect((await data.coverPhotos(testDb(), [recipe.id])).get(recipe.id)?.id).toBe(b);
  });

  it('refuses someone else’s upload or another recipe’s photo, saving nothing', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const theirs = await seedPhoto(owner);
    const elsewhere = await seedPhoto(editor, await seedRecipe(cookbookId, owner, 'Other'));
    signedInAs(editor);
    for (const id of [theirs, elsewhere, 'nope']) {
      expect(
        await recipeActions.createRecipeAction(cookbookId, { ...draft, photos: [{ id }] })
      ).toEqual({
        error: 'A photo couldn’t be added. Remove it and upload it again.',
      });
    }
    expect((await testDb().select().from(recipes)).map((r) => r.title)).toEqual(['Other']);
  });

  it('on edit keeps photos others added, adds yours, and frees the ones taken off', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const ownersPhoto = await seedPhoto(owner, recipeId, 0);
    const dropped = await seedPhoto(owner, recipeId, 1);
    const fresh = await seedPhoto(editor);
    signedInAs(editor);
    await expect(
      recipeActions.updateRecipeAction(recipeId, {
        ...draft,
        photos: [{ id: fresh }, { id: ownersPhoto }],
      })
    ).rejects.toThrow(`REDIRECT /recipes/${recipeId}`);
    expect((await data.recipePhotos(testDb(), recipeId)).map((p) => p.id)).toEqual([
      fresh,
      ownersPhoto,
    ]);
    expect(storage.remove).toHaveBeenCalledWith([expect.stringContaining(dropped)]);
    expect(await testDb().select().from(photos).where(eq(photos.id, dropped))).toEqual([]);
  });

  // regression: the action read the recipe, then wrote in a transaction; a delete
  // in between made attaching photos break the foreign key and the save threw a
  // raw database error instead of the "isn't available any more" message.
  it('on edit answers "isn\'t available any more" when the recipe is deleted mid-save', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const fresh = await seedPhoto(owner);
    signedInAs(owner);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .getCookbookAccess;
    vi.mocked(access.getCookbookAccess).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb().delete(recipes).where(eq(recipes.id, recipeId));
      return answer;
    });

    expect(
      await recipeActions.updateRecipeAction(recipeId, { ...draft, photos: [{ id: fresh }] })
    ).toEqual({ error: "This recipe isn't available any more." });
  });

  // regression: the update touching no row (recipe deleted after the check) was
  // not noticed, so with no photos to attach the save redirected as if it worked.
  it('on edit answers "isn\'t available any more" when a save with no photos finds the recipe deleted', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(owner);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .getCookbookAccess;
    vi.mocked(access.getCookbookAccess).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb().delete(recipes).where(eq(recipes.id, recipeId));
      return answer;
    });

    expect(await recipeActions.updateRecipeAction(recipeId, { ...draft, photos: [] })).toEqual({
      error: "This recipe isn't available any more.",
    });
  });

  it('refuses more than eleven', async () => {
    const { owner, cookbookId } = await seedFamily();
    const ids = [];
    for (let i = 0; i < 12; i++) ids.push({ id: await seedPhoto(owner) });
    signedInAs(owner);
    expect(
      (await recipeActions.createRecipeAction(cookbookId, { ...draft, photos: ids })).fieldErrors
    ).toMatchObject({
      photos: 'At most 11 photos',
    });
  });
});

describe('deleting frees the files', () => {
  it('a recipe’s, then a whole cookbook’s', async () => {
    const { owner, cookbookId } = await seedFamily();
    const first = await seedRecipe(cookbookId, owner, 'First');
    const second = await seedRecipe(cookbookId, owner, 'Second');
    const p1 = await seedPhoto(owner, first);
    const p2 = await seedPhoto(owner, second);
    signedInAs(owner);

    await expect(recipeActions.deleteRecipeAction(first)).rejects.toThrow('REDIRECT');
    expect(storage.remove).toHaveBeenLastCalledWith([expect.stringContaining(p1)]);

    const form = new FormData();
    form.set('cookbookId', cookbookId);
    form.set('confirmation', 'Family');
    await expect(cookbookActions.deleteCookbookAction({ error: null }, form)).rejects.toThrow(
      'REDIRECT /'
    );
    expect(storage.remove).toHaveBeenLastCalledWith([expect.stringContaining(p2)]);
    expect(await testDb().select().from(photos)).toEqual([]);
  });
});

describe('photo bookkeeping', () => {
  it('counts each person’s bytes', async () => {
    const owner = await seedUser('Counter');
    await seedPhoto(owner);
    await seedPhoto(owner);
    expect(await data.usedPhotoBytes(testDb(), owner)).toBe(200);
    expect(await data.coverPhotos(testDb(), [])).toEqual(new Map());
    expect(await data.lockPhotoUrlsOfRecipes(testDb(), [])).toEqual([]);
    expect(await data.logPhotos(testDb(), [])).toEqual(new Map());
  });
});
