import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cookbookMembers, cookbooks } from '@/db/schema';
import { createDefaultCookbook, deleteCookbook, listCookbooks } from '@/lib/cookbooks';
import { setupTestDb, testDb } from '../db';
import { addMember, seedCookbook, seedFamily, seedUser } from './seed';

setupTestDb();

describe('listCookbooks', () => {
  it('lists own cookbooks by name, and shared ones with owner name and role', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    await seedCookbook(viewer, 'Zucchini ideas');
    await seedCookbook(viewer, 'Baking');

    const { owned, shared } = await listCookbooks(testDb(), viewer);
    expect(owned.map((c) => c.name)).toEqual(['Baking', 'Zucchini ideas']);
    expect(shared).toEqual([
      { id: cookbookId, name: 'Family', recipeCount: 0, role: 'viewer', ownerName: 'Olga Owner' },
    ]);
    expect(JSON.stringify({ owned, shared })).not.toContain('@example.com');

    const ownerView = await listCookbooks(testDb(), owner);
    expect(ownerView.owned.map((c) => c.role)).toEqual(['owner']);
    expect(ownerView.shared).toEqual([]);
  });

  it('shows a stranger nothing of other people’s cookbooks', async () => {
    const { stranger } = await seedFamily();
    expect(await listCookbooks(testDb(), stranger)).toEqual({ owned: [], shared: [] });
  });
});

describe('createDefaultCookbook', () => {
  it('gives a new account "My cookbook"', async () => {
    const userId = await seedUser('New Person');
    const created = await createDefaultCookbook(testDb(), userId);
    expect(created).toMatchObject({ name: 'My cookbook', ownerId: userId });
  });
});

describe('deleteCookbook', () => {
  it('takes its memberships with it and leaves other cookbooks alone', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const other = await seedCookbook(owner, 'Other');
    await addMember(other, viewer, 'viewer');

    await deleteCookbook(testDb(), cookbookId);

    expect(await testDb().select().from(cookbooks).where(eq(cookbooks.id, cookbookId))).toEqual([]);
    const remaining = await testDb().select().from(cookbookMembers);
    expect(remaining.map((m) => m.cookbookId)).toEqual([other]);
  });
});
