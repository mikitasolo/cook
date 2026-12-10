import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@/db/client';
import { cookLogs, photos, recipes } from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { seedFamily } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const storage = vi.hoisted(() => ({ put: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/photos/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/photos/storage')>()),
  getPhotoStorage: () => storage,
}));

const data = await import('@/lib/photos/data');
const { GET } = await import('@/app/api/cron/sweep-photos/route');

setupTestDb();

const SECRET = 'cron-secret-for-tests';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

beforeEach(() => {
  storage.remove.mockReset().mockResolvedValue(undefined);
  vi.stubEnv('CRON_SECRET', SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function cronRequest(authorization?: string) {
  const headers = authorization === undefined ? undefined : { authorization };
  return new Request('http://test/api/cron/sweep-photos', { headers });
}

async function seedPhoto(ownerId: string, ageMs: number, recipeId: string | null = null) {
  const id = crypto.randomUUID();
  await testDb()
    .insert(photos)
    .values({
      id,
      ownerId,
      recipeId,
      storageKey: `uploads/${ownerId}/${id}.webp`,
      url: `https://store.test/uploads/${ownerId}/${id}.webp`,
      width: 10,
      height: 10,
      bytes: 100,
      createdAt: new Date(Date.now() - ageMs),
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

async function photoIds() {
  return (await testDb().select({ id: photos.id }).from(photos)).map((row) => row.id).sort();
}

const urlOf = (ownerId: string, id: string) => `https://store.test/uploads/${ownerId}/${id}.webp`;

describe('GET /api/cron/sweep-photos', () => {
  it('deletes only unattached uploads older than a week, then frees exactly their files', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const stale = await seedPhoto(editor, 7 * DAY + HOUR);
    // Left open overnight, or for days: still saveable.
    const fresh = await seedPhoto(editor, 7 * DAY - HOUR);
    const attachedOld = await seedPhoto(owner, 30 * DAY, recipeId);
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});

    const res = await GET(cronRequest(`Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: 1 });
    expect(await photoIds()).toEqual([fresh, attachedOld].sort());
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([urlOf(editor, stale)]);
    // Counts only: no URL, key or user id in the log.
    expect(log).toHaveBeenCalledExactlyOnceWith('photo_sweep deleted=1');
  });

  it('frees no files when there is nothing to sweep', async () => {
    const { editor } = await seedFamily();
    await seedPhoto(editor, HOUR);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = await GET(cronRequest(`Bearer ${SECRET}`));
    expect(await res.json()).toEqual({ deleted: 0 });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('refuses a missing, malformed or wrong token, sweeping nothing', async () => {
    const { editor } = await seedFamily();
    const stale = await seedPhoto(editor, 10 * DAY);
    for (const header of [
      undefined,
      '',
      SECRET,
      `Basic ${SECRET}`,
      'Bearer wrong',
      `Bearer ${SECRET}x`,
      'Bearer ',
    ]) {
      const res = await GET(cronRequest(header));
      expect(res.status, String(header)).toBe(401);
    }
    expect(await photoIds()).toEqual([stale]);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('compares the secret exactly as stored, as Vercel sends it', async () => {
    vi.stubEnv('CRON_SECRET', ' padded');
    vi.spyOn(console, 'info').mockImplementation(() => {});
    expect((await GET(cronRequest('Bearer  padded'))).status).toBe(200);
    expect((await GET(cronRequest('Bearer padded'))).status).toBe(401);
  });

  it('deletes nothing when there is no photo store to free the files from', async () => {
    const { editor } = await seedFamily();
    const stale = await seedPhoto(editor, 10 * DAY);
    const storageModule = await import('@/lib/photos/storage');
    vi.spyOn(storageModule, 'getPhotoStorage').mockImplementationOnce(() => {
      throw new Error('No Blob store');
    });
    await expect(GET(cronRequest(`Bearer ${SECRET}`))).rejects.toThrow('No Blob store');
    expect(await photoIds()).toEqual([stale]);
  });

  it('is off (404) when CRON_SECRET is unset or blank, whatever the request sends', async () => {
    const { editor } = await seedFamily();
    const stale = await seedPhoto(editor, 10 * DAY);
    for (const value of [undefined, '', '   ']) {
      vi.stubEnv('CRON_SECRET', value);
      for (const header of [undefined, 'Bearer ', 'Bearer undefined', `Bearer ${SECRET}`]) {
        expect((await GET(cronRequest(header))).status).toBe(404);
      }
    }
    expect(await photoIds()).toEqual([stale]);
    expect(storage.remove).not.toHaveBeenCalled();
  });
});

describe('sweepUnattachedPhotos', () => {
  it('takes the oldest first, at most the batch, leaving the rest for the next run', async () => {
    const { editor } = await seedFamily();
    const oldest = await seedPhoto(editor, 11 * DAY);
    const older = await seedPhoto(editor, 10 * DAY);
    const old = await seedPhoto(editor, 9 * DAY);
    expect(await data.sweepUnattachedPhotos(testDb(), { limit: 2 })).toEqual(
      expect.arrayContaining([urlOf(editor, oldest), urlOf(editor, older)])
    );
    expect(await photoIds()).toEqual([old]);
  });

  it('sweeps an old upload whose uploader was deleted', async () => {
    const { editor } = await seedFamily();
    const id = await seedPhoto(editor, 10 * DAY);
    await testDb().update(photos).set({ ownerId: null }).where(eq(photos.id, id));
    expect(await data.sweepUnattachedPhotos(testDb())).toEqual([urlOf(editor, id)]);
  });

  // regression: setRecipePhotos checked a photo was attachable, then updated it
  // by id alone. An upload swept (or handed back) between the two made the
  // update touch no row, and the save went through without the photo.
  // PGlite has one connection, so this runs the sweep inside the save's own
  // transaction, between its check and its write: it pins the save's half of the
  // race. The sweep's half (its outer WHERE re-checked under the row lock when a
  // save attached the row first) needs two connections; see backend.md.
  it('a save whose upload is swept between its check and its write is refused', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const upload = await seedPhoto(owner, 9 * DAY);

    const save = testDb().transaction(async (tx) => {
      // Run the sweep the moment the save starts writing, after its check passed.
      const racing = new Proxy(tx, {
        get(target, prop, receiver) {
          if (prop === 'update') {
            return (table: Parameters<Db['update']>[0]) => ({
              set(values: Record<string, unknown>) {
                const query = target.update(table).set(values);
                const run = query.then.bind(query);
                // A test double: the write runs only once the sweep has deleted the upload.
                Object.assign(query, {
                  then: (...handlers: Parameters<typeof run>) =>
                    data.sweepUnattachedPhotos(target).then(() => run(...handlers)),
                });
                return query;
              },
            });
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      return data.setRecipePhotos(racing, { recipeId, actorId: owner, photoIds: [upload] });
    });

    await expect(save).rejects.toBeInstanceOf(data.PhotoNotAttachable);
    // The transaction rolled back: the upload is still there, unattached, for the next sweep.
    const [row] = await testDb().select().from(photos).where(eq(photos.id, upload));
    expect(row.recipeId).toBeNull();
  });

  it('never takes a photo a save has attached, however old the upload', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const upload = await seedPhoto(owner, 9 * DAY);
    await testDb().transaction((tx) =>
      data.setRecipePhotos(tx, { recipeId, actorId: owner, photoIds: [upload] })
    );
    expect(await data.sweepUnattachedPhotos(testDb())).toEqual([]);
    expect(await photoIds()).toEqual([upload]);
  });

  // regression: the sweep took "unattached" to mean `recipe_id IS NULL`, so once
  // photos could go on a cook log entry (COOK-26) it would have deleted every
  // log photo a week after upload.
  it('never takes a photo on a cook log entry, however old', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const [log] = await testDb()
      .insert(cookLogs)
      .values({ recipeId, userId: viewer, cookedOn: '2026-12-01' })
      .returning();
    const upload = await seedPhoto(viewer, 30 * DAY);
    await testDb().transaction((tx) =>
      data.setLogPhotos(tx, { cookLogId: log.id, actorId: viewer, photoIds: [upload] })
    );
    expect(await data.sweepUnattachedPhotos(testDb())).toEqual([]);
    expect(await photoIds()).toEqual([upload]);

    const res = await GET(cronRequest(`Bearer ${SECRET}`));
    expect(await res.json()).toEqual({ deleted: 0 });
    expect(storage.remove).not.toHaveBeenCalled();
  });
});
