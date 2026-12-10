import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cookbookMembers,
  cookbooks,
  cookLogs,
  inviteLinks,
  mealPlanEntries,
  photos,
  recipeMarks,
  recipes,
  sessions,
  shoppingLists,
  users,
  verificationTokens,
} from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { addMember, seedCookbook, seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
const signOut = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', () => ({ signOut }));
const storage = vi.hoisted(() => ({ put: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/photos/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/photos/storage')>()),
  getPhotoStorage: () => storage,
}));

const { deleteAccountAction } = await import('@/app/(app)/account/actions');
const exportRoute = await import('@/app/(app)/account/export/route');
const account = await import('@/lib/account');
const { addCookLog, listCookLog } = await import('@/lib/cookLog/data');
const { getCookbookAccess } = await import('@/lib/access');
const { createCookbook } = await import('@/lib/cookbooks');
const { addUploadedPhoto } = await import('@/lib/photos/data');
const { isForeignKeyViolation } = await import('@/lib/dbErrors');
const rateLimits = await import('@/lib/rateLimit');

setupTestDb();

const idle = { error: null };
const PHRASE = 'delete my account';

beforeEach(() => {
  currentUser.mockReset();
  signOut.mockReset().mockResolvedValue(undefined);
  storage.remove.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  rateLimits.__setLimiters(null);
});

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

function form(confirmation: string) {
  const data = new FormData();
  data.set('confirmation', confirmation);
  return data;
}

const urlOf = (id: string) => `https://store.test/uploads/${id}.webp`;

async function seedPhoto(ownerId: string, parent: { recipeId?: string; cookLogId?: string } = {}) {
  const id = crypto.randomUUID();
  await testDb()
    .insert(photos)
    .values({
      id,
      ownerId,
      ...parent,
      storageKey: `uploads/${id}.webp`,
      url: urlOf(id),
      width: 10,
      height: 10,
      bytes: 100,
    });
  return id;
}

async function seedRecipe(cookbookId: string, createdBy: string, title = 'Plov') {
  const [row] = await testDb()
    .insert(recipes)
    .values({ cookbookId, createdBy, title, tags: ['rice'] })
    .returning();
  return row.id;
}

async function seedSession(userId: string) {
  const sessionToken = crypto.randomUUID();
  await testDb()
    .insert(sessions)
    .values({ sessionToken, userId, expires: new Date(Date.now() + 86_400_000) });
  return sessionToken;
}

function shoppingLine(id: string, name: string) {
  return { id, name, quantity: '1', unit: 'l', note: null, checked: false, from: ['Plov'] };
}

const log = { cookedOn: '2026-12-01', rating: 4, notes: 'Crispy' };

async function photoRow(id: string) {
  const [row] = await testDb().select().from(photos).where(eq(photos.id, id));
  return row ?? null;
}

describe('deleteAccountAction', () => {
  it('sends a signed-out visitor to sign in', async () => {
    signedInAs(null);
    await expect(deleteAccountAction(idle, form(PHRASE))).rejects.toThrow('REDIRECT /sign-in');
  });

  it.each(['', 'delete', 'delete my acount', 'Olga Owner'])(
    'refuses without the exact phrase (%j), deleting nothing',
    async (typed) => {
      const { owner, cookbookId } = await seedFamily();
      signedInAs(owner);
      expect(await deleteAccountAction(idle, form(typed))).toEqual({
        error: 'Type “delete my account” to confirm',
      });
      expect(await getCookbookAccess(testDb(), owner, cookbookId)).not.toBeNull();
      expect(signOut).not.toHaveBeenCalled();
      expect(storage.remove).not.toHaveBeenCalled();
    }
  );

  it('takes the phrase in any case and spacing', async () => {
    const user = await seedUser('Casey');
    signedInAs(user);
    await deleteAccountAction(idle, form('  Delete   MY account '));
    expect(await testDb().select().from(users)).toEqual([]);
  });

  it('deletes an owned cookbook along with its files, for its members too', async () => {
    const { owner, editor, viewer, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, editor);
    const onRecipe = await seedPhoto(editor, { recipeId });
    const entry = await addCookLog(testDb(), { recipeId, userId: viewer, ...log });
    const onLog = await seedPhoto(viewer, { cookLogId: entry.id });
    const mine = await seedPhoto(owner);
    await testDb()
      .insert(inviteLinks)
      .values({
        cookbookId,
        tokenHash: 'h'.repeat(43),
        role: 'viewer',
        createdBy: owner,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
    // Another of the members' cookbooks, and an upload of theirs: untouched.
    const elsewhere = await seedCookbook(editor, 'Eddie’s');
    const theirs = await seedPhoto(viewer);
    signedInAs(owner);

    await deleteAccountAction(idle, form(PHRASE));

    expect(await testDb().select().from(cookbooks).where(eq(cookbooks.id, cookbookId))).toEqual([]);
    expect(await testDb().select().from(recipes)).toEqual([]);
    expect(await testDb().select().from(cookLogs)).toEqual([]);
    expect(await testDb().select().from(inviteLinks)).toEqual([]);
    expect(await testDb().select().from(cookbookMembers)).toEqual([]);
    expect(storage.remove).toHaveBeenCalledOnce();
    expect(new Set(storage.remove.mock.calls[0][0])).toEqual(
      new Set([urlOf(onRecipe), urlOf(onLog), urlOf(mine)])
    );
    expect(await photoRow(theirs)).not.toBeNull();
    expect(await getCookbookAccess(testDb(), editor, elsewhere)).not.toBeNull();
    expect((await testDb().select().from(users)).map((user) => user.id).sort()).toEqual(
      [editor, viewer, stranger].sort()
    );
    expect(signOut).toHaveBeenCalledWith({ redirectTo: '/sign-in?deleted=1' });
  });

  it('keeps a shared cookbook alive when a member deletes their account', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, editor, 'Eddie’s plov');
    const onRecipe = await seedPhoto(editor, { recipeId });
    const entry = await addCookLog(testDb(), { recipeId, userId: editor, ...log });
    const onLog = await seedPhoto(editor, { cookLogId: entry.id });
    const unsaved = await seedPhoto(editor);
    signedInAs(editor);

    await deleteAccountAction(idle, form(PHRASE));

    // The cookbook and everyone else in it are as they were.
    expect(await getCookbookAccess(testDb(), owner, cookbookId)).toMatchObject({ role: 'owner' });
    expect(await getCookbookAccess(testDb(), viewer, cookbookId)).toMatchObject({
      role: 'viewer',
    });
    expect(await getCookbookAccess(testDb(), editor, cookbookId)).toBeNull();
    // Their recipe and cook stay, by "Someone" (no author), with their photos.
    const [recipe] = await testDb().select().from(recipes).where(eq(recipes.id, recipeId));
    expect(recipe).toMatchObject({ title: 'Eddie’s plov', createdBy: null });
    const [kept] = await listCookLog(testDb(), recipeId, owner);
    expect(kept).toMatchObject({ id: entry.id, cookName: null, mine: false, notes: 'Crispy' });
    expect(kept.photos.map((p) => p.id)).toEqual([onLog]);
    expect(await photoRow(onRecipe)).toMatchObject({ recipeId, ownerId: null });
    // Only the upload no save took is gone, with its file.
    expect(await photoRow(unsaved)).toBeNull();
    expect(storage.remove).toHaveBeenCalledWith([urlOf(unsaved)]);
  });

  it('revokes every session of theirs, and only theirs', async () => {
    const { owner, viewer } = await seedFamily();
    await seedSession(viewer);
    await seedSession(viewer);
    const ownersSession = await seedSession(owner);
    signedInAs(viewer);

    await deleteAccountAction(idle, form(PHRASE));

    expect((await testDb().select().from(sessions)).map((s) => s.sessionToken)).toEqual([
      ownersSession,
    ]);
  });

  it('deletes their shopping list with the account, and nobody else’s', async () => {
    const { owner, viewer } = await seedFamily();
    await testDb()
      .insert(shoppingLists)
      .values([
        { userId: viewer, items: [shoppingLine('v1', 'Milk')], version: 1 },
        { userId: owner, items: [shoppingLine('o1', 'Rice')], version: 1 },
      ]);
    signedInAs(viewer);

    await deleteAccountAction(idle, form(PHRASE));

    const left = await testDb().select().from(shoppingLists);
    expect(left.map((row) => row.userId)).toEqual([owner]);
  });

  it('drops pending sign-in links for the address, not anyone else’s', async () => {
    const user = await seedUser('Lena', 'lena@example.com');
    const expires = new Date(Date.now() + 600_000);
    await testDb()
      .insert(verificationTokens)
      .values([
        { identifier: 'lena@example.com', token: 'a', expires },
        { identifier: 'other@example.com', token: 'b', expires },
      ]);
    signedInAs(user);

    await deleteAccountAction(idle, form(PHRASE));

    expect((await testDb().select().from(verificationTokens)).map((t) => t.identifier)).toEqual([
      'other@example.com',
    ]);
  });

  it('signs out a stale session whose account is already gone, freeing nothing', async () => {
    signedInAs('gone-user');
    await deleteAccountAction(idle, form(PHRASE));
    expect(storage.remove).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('still signs out when the store can’t free the files, logging no URL', async () => {
    const user = await seedUser('Unlucky');
    const id = await seedPhoto(user);
    storage.remove.mockRejectedValue(new Error(`blob down for ${urlOf(id)}`));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    signedInAs(user);
    try {
      await deleteAccountAction(idle, form(PHRASE));
      expect(await testDb().select().from(users)).toEqual([]);
      expect(signOut).toHaveBeenCalledOnce();
      expect(error).toHaveBeenCalledOnce();
      expect(String(error.mock.calls[0][0])).not.toContain(id);
    } finally {
      error.mockRestore();
    }
  });
});

describe('deleteAccount ordering', () => {
  it('leaves an upload that a save attached first on what it’s on', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const id = await seedPhoto(editor);
    // The save commits before the deletion runs.
    await testDb().update(photos).set({ recipeId }).where(eq(photos.id, id));

    expect(await account.deleteAccount(testDb(), editor)).toEqual({ files: [] });
    expect(await photoRow(id)).toMatchObject({ recipeId, ownerId: null });
  });

  it('refuses a cookbook or an upload for the account once it’s gone', async () => {
    const user = await seedUser('Late');
    await account.deleteAccount(testDb(), user);

    const created = createCookbook(testDb(), user, 'Too late');
    await expect(created).rejects.toSatisfy(isForeignKeyViolation);
    const uploaded = addUploadedPhoto(testDb(), {
      ownerId: user,
      storageKey: 'uploads/late/x.webp',
      url: urlOf('late'),
      width: 1,
      height: 1,
      bytes: 1,
    });
    await expect(uploaded).rejects.toSatisfy(isForeignKeyViolation);
  });

  it('runs again after losing a deadlock to a concurrent save', async () => {
    const { owner, cookbookId } = await seedFamily();
    let calls = 0;
    const flaky = {
      transaction: (run: Parameters<ReturnType<typeof testDb>['transaction']>[0]) => {
        calls++;
        if (calls === 1)
          return Promise.reject(Object.assign(new Error('deadlock'), { code: '40P01' }));
        return testDb().transaction(run);
      },
    } as unknown as ReturnType<typeof testDb>;

    expect(await account.deleteAccount(flaky, owner)).toEqual({ files: [] });
    expect(calls).toBe(2);
    expect(await getCookbookAccess(testDb(), owner, cookbookId)).toBeNull();
  });

  it('gives up after a few lost races, and never retries other errors', async () => {
    const failing = (code: string) => {
      const transaction = vi.fn(() => Promise.reject(Object.assign(new Error(code), { code })));
      return { db: { transaction } as unknown as ReturnType<typeof testDb>, transaction };
    };
    const deadlocked = failing('40P01');
    await expect(account.deleteAccount(deadlocked.db, 'x')).rejects.toThrow('40P01');
    expect(deadlocked.transaction).toHaveBeenCalledTimes(3);
    const broken = failing('23505');
    await expect(account.deleteAccount(broken.db, 'x')).rejects.toThrow('23505');
    expect(broken.transaction).toHaveBeenCalledOnce();
  });

  it('answers null for an account that’s already gone', async () => {
    expect(await account.deleteAccount(testDb(), 'nobody')).toBeNull();
  });
});

describe('listOwnedCookbooks', () => {
  it('lists only the caller’s own cookbooks, with how many people each is shared with', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const solo = await seedCookbook(owner, 'Alone');
    await seedCookbook(editor, 'Not mine');
    expect(await account.listOwnedCookbooks(testDb(), owner)).toEqual([
      { id: solo, name: 'Alone', memberCount: 0 },
      { id: cookbookId, name: 'Family', memberCount: 2 },
    ]);
    expect(await account.listOwnedCookbooks(testDb(), 'nobody')).toEqual([]);
  });
});

describe('GET /account/export', () => {
  async function download() {
    const res = await exportRoute.GET();
    return { res, body: res.status === 200 ? JSON.parse(await res.text()) : await res.text() };
  }

  it('refuses a signed-out visitor', async () => {
    signedInAs(null);
    const { res } = await download();
    expect(res.status).toBe(401);
  });

  it('refuses a stale session whose account is gone', async () => {
    signedInAs('gone-user');
    expect((await download()).res.status).toBe(401);
  });

  it('hands the owner their cookbooks, recipes and every cook, naming people without emails', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, editor);
    const cover = await seedPhoto(editor, { recipeId });
    const entry = await addCookLog(testDb(), { recipeId, userId: viewer, ...log });
    const onLog = await seedPhoto(viewer, { cookLogId: entry.id });
    await addCookLog(testDb(), {
      recipeId,
      userId: owner,
      cookedOn: '2026-12-02',
      rating: null,
      notes: null,
    });
    signedInAs(owner);

    const { res, body } = await download();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="cook-export-\d{4}-\d{2}-\d{2}\.json"$/
    );
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(body).toMatchObject({
      format: 'cook-export',
      version: 1,
      profile: { name: 'Olga Owner', email: 'olga.owner@example.com' },
      ownedCookbooks: [
        {
          name: 'Family',
          recipes: [
            {
              title: 'Plov',
              tags: ['rice'],
              photos: [urlOf(cover)],
              cookLog: [
                {
                  cookedOn: '2026-12-01',
                  rating: 4,
                  cook: 'Vera Viewer',
                  byYou: false,
                  photos: [urlOf(onLog)],
                },
                {
                  cookedOn: '2026-12-02',
                  rating: null,
                  cook: 'Olga Owner',
                  byYou: true,
                  photos: [],
                },
              ],
            },
          ],
        },
      ],
      recipesInSharedCookbooks: [],
      cookLogInOtherCookbooks: [],
    });
    const text = JSON.stringify(body);
    for (const email of ['eddie.editor@', 'vera.viewer@', 'sam.stranger@']) {
      expect(text).not.toContain(email);
    }
  });

  it('hands a member what they added to shared cookbooks, and nothing of anyone else’s', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const theirRecipe = await seedRecipe(cookbookId, editor, 'Eddie’s plov');
    const ownersRecipe = await seedRecipe(cookbookId, owner, 'Olga’s soup');
    await addCookLog(testDb(), { recipeId: ownersRecipe, userId: editor, ...log });
    await addCookLog(testDb(), { recipeId: theirRecipe, userId: viewer, ...log, notes: 'Vera’s' });
    signedInAs(editor);

    const { body } = await download();

    expect(body.profile).toMatchObject({ name: 'Eddie Editor', email: 'eddie.editor@example.com' });
    expect(body.ownedCookbooks).toEqual([]);
    expect(body.recipesInSharedCookbooks).toEqual([
      expect.objectContaining({ cookbook: 'Family', title: 'Eddie’s plov' }),
    ]);
    expect(body.cookLogInOtherCookbooks).toEqual([
      expect.objectContaining({ cookbook: 'Family', recipe: 'Olga’s soup', notes: 'Crispy' }),
    ]);
    const text = JSON.stringify(body);
    expect(text).not.toContain('Vera’s');
    expect(text).not.toContain('olga.owner@');
  });

  it('hands over only their own marks, and none in a cookbook they’ve left', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const plov = await seedRecipe(cookbookId, owner, 'Plov');
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    const other = await seedCookbook(await seedUser('Olga Two'), 'Secret');
    await addMember(other, editor, 'viewer');
    const hidden = await seedRecipe(other, owner, 'Hidden');
    await testDb()
      .insert(recipeMarks)
      .values([
        { userId: editor, recipeId: plov, kind: 'favorite' },
        { userId: editor, recipeId: plov, kind: 'want' },
        { userId: editor, recipeId: hidden, kind: 'want' },
        { userId: viewer, recipeId: soup, kind: 'favorite' },
        { userId: owner, recipeId: soup, kind: 'want' },
      ]);
    await testDb().delete(cookbookMembers).where(eq(cookbookMembers.cookbookId, other));
    signedInAs(editor);

    const { body } = await download();

    expect(body.marks).toEqual([
      { recipeId: plov, recipe: 'Plov', cookbook: 'Family', kind: 'favorite' },
      { recipeId: plov, recipe: 'Plov', cookbook: 'Family', kind: 'want' },
    ]);
    expect(JSON.stringify(body)).not.toContain('Hidden');
  });

  it('hands over their own shopping list, and nobody else’s', async () => {
    const { owner, viewer } = await seedFamily();
    await testDb()
      .insert(shoppingLists)
      .values([
        { userId: viewer, items: [{ ...shoppingLine('v1', 'Milk'), checked: true }], version: 3 },
        { userId: owner, items: [shoppingLine('o1', 'Owner’s caviar')], version: 1 },
      ]);
    signedInAs(viewer);

    const { body } = await download();

    expect(body.shoppingList).toEqual([
      { name: 'Milk', quantity: '1', unit: 'l', note: null, checked: true, from: ['Plov'] },
    ]);
    expect(JSON.stringify(body)).not.toContain('caviar');
  });

  it('hands over an empty shopping list when there is none', async () => {
    const { viewer } = await seedFamily();
    signedInAs(viewer);
    const { body } = await download();
    expect(body.shoppingList).toEqual([]);
  });

  it('keeps a cook logged in a cookbook they’ve left, without naming the cookbook', async () => {
    const owner = await seedUser('Olga Owner');
    const former = await seedUser('Fay Former');
    const cookbookId = await seedCookbook(owner, 'Secret');
    await addMember(cookbookId, former, 'editor');
    const recipeId = await seedRecipe(cookbookId, former, 'Renamed later');
    await addCookLog(testDb(), { recipeId, userId: former, ...log });
    await testDb().delete(cookbookMembers).where(eq(cookbookMembers.userId, former));
    signedInAs(former);

    const { body } = await download();

    expect(body.recipesInSharedCookbooks).toEqual([]);
    expect(body.cookLogInOtherCookbooks).toEqual([
      expect.objectContaining({ cookbook: null, recipe: null, notes: 'Crispy' }),
    ]);
    expect(JSON.stringify(body)).not.toContain('Secret');
    expect(JSON.stringify(body)).not.toContain('Renamed later');
  });

  it('hands over the meals they planned, private and shared, and none in a cookbook they’ve left', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const plov = await seedRecipe(cookbookId, owner, 'Plov');
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    const other = await seedCookbook(await seedUser('Olga Two'), 'Secret');
    await addMember(other, editor, 'viewer');
    const hidden = await seedRecipe(other, owner, 'Hidden');
    const logged = await addCookLog(testDb(), { recipeId: soup, userId: editor, ...log });
    await testDb()
      .insert(mealPlanEntries)
      .values([
        { userId: editor, recipeId: soup, day: '2026-12-08', cookbookId, cookLogId: logged.id },
        { userId: editor, recipeId: plov, day: '2026-12-07' },
        { userId: editor, recipeId: hidden, day: '2026-12-07', cookbookId: other },
        // Someone else's meals, shared or not, aren't the editor's data.
        { userId: viewer, recipeId: plov, day: '2026-12-09', cookbookId },
        { userId: owner, recipeId: soup, day: '2026-12-09' },
      ]);
    await testDb().delete(cookbookMembers).where(eq(cookbookMembers.cookbookId, other));
    signedInAs(editor);

    const { body } = await download();

    expect(body.mealPlan).toEqual([
      {
        day: '2026-12-07',
        recipeId: plov,
        recipe: 'Plov',
        cookbook: 'Family',
        shared: false,
        cooked: false,
      },
      {
        day: '2026-12-08',
        recipeId: soup,
        recipe: 'Soup',
        cookbook: 'Family',
        shared: true,
        cooked: true,
      },
    ]);
    expect(JSON.stringify(body)).not.toContain('Hidden');
    expect(JSON.stringify(body)).not.toContain('2026-12-09');
  });

  it('is rate limited per person', async () => {
    const user = await seedUser('Eager');
    signedInAs(user);
    const limit = vi.fn(async () => ({ success: false, reset: Date.now() + 120_000 }));
    rateLimits.__setLimiters({ dataExport: { limit } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { res, body } = await download();
      expect(res.status).toBe(429);
      expect(res.headers.get('retry-after')).toBe('120');
      expect(body).toBe('You’ve downloaded your data a few times already. Try again in 2 minutes.');
      expect(limit).toHaveBeenCalledWith(rateLimits.storedKey(rateLimits.userKey(user)));
    } finally {
      warn.mockRestore();
    }
  });

  it('fails open when the limiter’s store is down', async () => {
    const user = await seedUser('Lucky');
    signedInAs(user);
    rateLimits.__setLimiters({
      dataExport: {
        limit: vi.fn(async () => {
          throw new Error('redis down');
        }),
      },
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await download()).res.status).toBe(200);
    } finally {
      error.mockRestore();
    }
  });
});
