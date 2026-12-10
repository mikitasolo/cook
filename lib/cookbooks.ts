import 'server-only';
import { asc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbookMembers, cookbooks, users, type Cookbook, type MemberRole } from '@/db/schema';
import { can } from './access';
import { DEFAULT_COOKBOOK_NAME } from './cookbookName';
import { recipeCounts } from './recipes/data';

export interface CookbookSummary {
  id: string;
  name: string;
  recipeCount: number;
  role: 'owner' | MemberRole;
  /** Display name of the owner, for cookbooks shared with the caller. Never an email. */
  ownerName: string | null;
}

/**
 * The cookbooks the caller can open: their own first, then shared ones, each
 * by name. `withCounts: false` skips counting recipes (every count is then 0).
 */
export async function listCookbooks(
  db: Db,
  userId: string,
  { withCounts = true }: { withCounts?: boolean } = {}
): Promise<{ owned: CookbookSummary[]; shared: CookbookSummary[] }> {
  const owned = await db
    .select({ id: cookbooks.id, name: cookbooks.name })
    .from(cookbooks)
    .where(eq(cookbooks.ownerId, userId))
    .orderBy(asc(cookbooks.name), asc(cookbooks.createdAt));

  const shared = await db
    .select({
      id: cookbooks.id,
      name: cookbooks.name,
      role: cookbookMembers.role,
      ownerName: users.name,
    })
    .from(cookbookMembers)
    .innerJoin(cookbooks, eq(cookbooks.id, cookbookMembers.cookbookId))
    .innerJoin(users, eq(users.id, cookbooks.ownerId))
    .where(eq(cookbookMembers.userId, userId))
    .orderBy(asc(cookbooks.name), asc(cookbooks.createdAt));

  const counts = withCounts
    ? await recipeCounts(
        db,
        [...owned, ...shared].map((c) => c.id)
      )
    : new Map<string, number>();
  const withCount = <T extends { id: string }>(row: T) => ({
    ...row,
    recipeCount: counts.get(row.id) ?? 0,
  });
  return {
    owned: owned.map((row) => withCount({ ...row, role: 'owner' as const, ownerName: null })),
    shared: shared.map(withCount),
  };
}

export interface CopyTarget {
  id: string;
  name: string;
  /** Display name of the owner, for cookbooks shared with the caller. Never an email. */
  ownerName: string | null;
}

/**
 * The cookbooks the caller may add recipes to (`editRecipes`), other than
 * `exceptCookbookId`: where a recipe can be copied to. Their own first.
 */
export async function copyTargets(
  db: Db,
  userId: string,
  exceptCookbookId: string
): Promise<CopyTarget[]> {
  const { owned, shared } = await listCookbooks(db, userId, { withCounts: false });
  return [...owned, ...shared]
    .filter((c) => c.id !== exceptCookbookId && can(c.role, 'editRecipes'))
    .map(({ id, name, ownerName }) => ({ id, name, ownerName }));
}

export async function createCookbook(db: Db, ownerId: string, name: string): Promise<Cookbook> {
  const [created] = await db.insert(cookbooks).values({ ownerId, name }).returning();
  return created;
}

/** A new account's first cookbook, so the home page always has somewhere to add a recipe. */
export async function createDefaultCookbook(db: Db, ownerId: string): Promise<Cookbook> {
  return createCookbook(db, ownerId, DEFAULT_COOKBOOK_NAME);
}

export async function renameCookbook(db: Db, cookbookId: string, name: string): Promise<void> {
  await db
    .update(cookbooks)
    .set({ name, updatedAt: new Date() })
    .where(eq(cookbooks.id, cookbookId));
}

/** Deletes the cookbook; its members, recipes and logs go with it (foreign-key cascades). */
export async function deleteCookbook(db: Db, cookbookId: string): Promise<void> {
  await db.delete(cookbooks).where(eq(cookbooks.id, cookbookId));
}
