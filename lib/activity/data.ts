import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbookMembers, cookbooks, cookLogs, recipes, users } from '@/db/schema';
import { authorizeCookbook, canReadCookbookSql } from '@/lib/access';
import type { ActivityActor } from './format';

/*
 * A cookbook's recent activity, derived from the rows it already has (no
 * events table): recipes added, cooks logged, people who joined. Whatever is
 * deleted (a recipe, a log entry, a member who left) drops out of the feed
 * with its row, and nothing outside the cookbook is ever read. Only display
 * names leave here, never an email; log notes stay on the recipe page.
 */

interface ActivityBase extends ActivityActor {
  /** Unique across kinds, for React keys. */
  key: string;
  /** When it happened (the row was written); the feed is newest first by this. */
  at: Date;
}

export type ActivityItem =
  | (ActivityBase & { kind: 'recipeAdded'; recipeId: string; recipeTitle: string })
  | (ActivityBase & {
      kind: 'cooked';
      recipeId: string;
      recipeTitle: string;
      /** The calendar day it was cooked (YYYY-MM-DD). */
      cookedOn: string;
      rating: number | null;
    })
  | (ActivityBase & { kind: 'joined' });

export interface CookbookActivity {
  /** The cookbook has members besides its owner: only then is a feed worth showing. */
  shared: boolean;
  items: ActivityItem[];
}

/** How many events the cookbook page shows. */
export const ACTIVITY_LIMIT = 10;

/**
 * The newest `limit` events in a cookbook, or null when `userId` can't open it
 * (missing and not shared answer the same). Access is checked up front through
 * `authorizeCookbook` and again inside every query (`canReadCookbookSql`), so
 * someone removed between the two reads gets nothing.
 */
export async function getCookbookActivity(
  db: Db,
  userId: string,
  cookbookId: string,
  limit = ACTIVITY_LIMIT
): Promise<CookbookActivity | null> {
  const access = await authorizeCookbook(db, userId, cookbookId, 'read');
  if (!access.ok) return null;
  const inThisCookbook = and(eq(cookbooks.id, cookbookId), canReadCookbookSql(db, userId));

  const [added, cooked, joined, anyMember] = await Promise.all([
    db
      .select({
        id: recipes.id,
        at: recipes.createdAt,
        actorId: recipes.createdBy,
        actorName: users.name,
        title: recipes.title,
      })
      .from(recipes)
      .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
      .leftJoin(users, eq(users.id, recipes.createdBy))
      .where(inThisCookbook)
      .orderBy(desc(recipes.createdAt))
      .limit(limit),
    db
      .select({
        id: cookLogs.id,
        at: cookLogs.createdAt,
        actorId: cookLogs.userId,
        actorName: users.name,
        recipeId: recipes.id,
        title: recipes.title,
        cookedOn: cookLogs.cookedOn,
        rating: cookLogs.rating,
      })
      .from(cookLogs)
      .innerJoin(recipes, eq(recipes.id, cookLogs.recipeId))
      .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
      .leftJoin(users, eq(users.id, cookLogs.userId))
      .where(inThisCookbook)
      .orderBy(desc(cookLogs.createdAt))
      .limit(limit),
    db
      .select({
        actorId: cookbookMembers.userId,
        at: cookbookMembers.createdAt,
        actorName: users.name,
      })
      .from(cookbookMembers)
      .innerJoin(cookbooks, eq(cookbooks.id, cookbookMembers.cookbookId))
      .innerJoin(users, eq(users.id, cookbookMembers.userId))
      .where(inThisCookbook)
      .orderBy(desc(cookbookMembers.createdAt))
      .limit(limit),
    db
      .select({ userId: cookbookMembers.userId })
      .from(cookbookMembers)
      .innerJoin(cookbooks, eq(cookbooks.id, cookbookMembers.cookbookId))
      .where(inThisCookbook)
      .limit(1),
  ]);

  const mine = (actorId: string | null) => actorId !== null && actorId === userId;
  const items: ActivityItem[] = [
    ...added.map((r) => ({
      kind: 'recipeAdded' as const,
      key: `recipe:${r.id}`,
      at: r.at,
      actorName: r.actorName,
      mine: mine(r.actorId),
      recipeId: r.id,
      recipeTitle: r.title,
    })),
    ...cooked.map((r) => ({
      kind: 'cooked' as const,
      key: `cook:${r.id}`,
      at: r.at,
      actorName: r.actorName,
      mine: mine(r.actorId),
      recipeId: r.recipeId,
      recipeTitle: r.title,
      cookedOn: r.cookedOn,
      rating: r.rating,
    })),
    ...joined.map((r) => ({
      kind: 'joined' as const,
      key: `joined:${r.actorId}`,
      at: r.at,
      actorName: r.actorName,
      mine: mine(r.actorId),
    })),
  ];
  items.sort((a, b) => b.at.getTime() - a.at.getTime());
  return { shared: anyMember.length > 0, items: items.slice(0, limit) };
}
