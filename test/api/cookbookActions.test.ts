import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbooks } from '@/db/schema';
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

const { createCookbookAction, deleteCookbookAction, renameCookbookAction } =
  await import('@/app/(app)/cookbooks/actions');

setupTestDb();

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function nameOf(cookbookId: string) {
  const [row] = await testDb().select().from(cookbooks).where(eq(cookbooks.id, cookbookId));
  return row?.name;
}

const idle = { error: null };

beforeEach(() => {
  currentUser.mockReset();
});

describe('createCookbookAction', () => {
  it('sends a signed-out visitor to sign in', async () => {
    signedInAs(null);
    await expect(createCookbookAction(idle, form({ name: 'Baking' }))).rejects.toThrow(
      'REDIRECT /sign-in'
    );
  });

  it('refuses a blank name', async () => {
    const { owner } = await seedFamily();
    signedInAs(owner);
    expect(await createCookbookAction(idle, form({ name: '  ' }))).toEqual({
      error: 'Give it a name',
    });
  });

  it('creates it for the caller and opens it', async () => {
    const { stranger } = await seedFamily();
    signedInAs(stranger);
    await expect(createCookbookAction(idle, form({ name: ' Baking ' }))).rejects.toThrow(
      /^REDIRECT \/cookbooks\//
    );
    const [created] = await testDb()
      .select()
      .from(cookbooks)
      .where(eq(cookbooks.ownerId, stranger));
    expect(created.name).toBe('Baking');
  });
});

describe('renameCookbookAction', () => {
  it('lets the owner rename', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    expect(await renameCookbookAction(idle, form({ cookbookId, name: 'Our kitchen' }))).toEqual(
      idle
    );
    expect(await nameOf(cookbookId)).toBe('Our kitchen');
  });

  it.each(['editor', 'viewer'] as const)('refuses an %s, changing nothing', async (who) => {
    const family = await seedFamily();
    signedInAs(family[who]);
    expect(
      await renameCookbookAction(idle, form({ cookbookId: family.cookbookId, name: 'Mine now' }))
    ).toEqual({ error: 'Only the owner can do that.' });
    expect(await nameOf(family.cookbookId)).toBe('Family');
  });

  it('answers a stranger exactly as for a cookbook that doesn’t exist', async () => {
    const { stranger, cookbookId } = await seedFamily();
    signedInAs(stranger);
    const forStranger = await renameCookbookAction(idle, form({ cookbookId, name: 'X' }));
    const forMissing = await renameCookbookAction(idle, form({ cookbookId: 'nope', name: 'X' }));
    expect(forStranger).toEqual(forMissing);
    expect(await nameOf(cookbookId)).toBe('Family');
  });

  it('refuses an invalid name', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    expect((await renameCookbookAction(idle, form({ cookbookId, name: '' }))).error).toBeTruthy();
    expect(await nameOf(cookbookId)).toBe('Family');
  });
});

describe('deleteCookbookAction', () => {
  it('needs the name typed to confirm', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    const state = await deleteCookbookAction(idle, form({ cookbookId, confirmation: 'Famil' }));
    expect(state.error).toMatch(/Type the cookbook’s name/);
    expect(await nameOf(cookbookId)).toBe('Family');
  });

  it('lets the owner delete, then goes home', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    await expect(
      deleteCookbookAction(idle, form({ cookbookId, confirmation: ' family ' }))
    ).rejects.toThrow(/^REDIRECT \/$/);
    expect(await nameOf(cookbookId)).toBeUndefined();
  });

  it.each(['editor', 'viewer', 'stranger'] as const)('never lets a %s delete', async (who) => {
    const family = await seedFamily();
    signedInAs(family[who]);
    const state = await deleteCookbookAction(
      idle,
      form({ cookbookId: family.cookbookId, confirmation: 'Family' })
    );
    expect(state.error).toBeTruthy();
    expect(await nameOf(family.cookbookId)).toBe('Family');
  });
});
