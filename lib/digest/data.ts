import 'server-only';
import { and, desc, eq, gt, isNull, lte, ne, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbookMembers, cookbooks, cookLogs, emailDigests, recipes, users } from '@/db/schema';
import { canReadCookbookSql } from '@/lib/access';
import type { Locale } from '@/lib/i18n/config';
import type { DigestCookbook, DigestItem } from './email';

/*
 * The weekly email of activity in your cookbooks (COOK-31): who gets it, and
 * what goes in it. Off unless the person turns it on. What it reports is
 * derived from the rows the activity feed reads (recipes added, cooks logged,
 * people who joined), only in cookbooks the recipient can open, decided in the
 * same query (`canReadCookbookSql`), and only what other people did. People
 * are named by display name, never email; log notes stay out of it.
 */

/** Each kind of event read per recipient and run: plenty for a family, and a bound on one email. */
const ROWS_PER_KIND = 200;
/** Lines one cookbook shows before "and N more". */
export const ITEMS_PER_COOKBOOK = 8;

export async function isDigestOn(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ enabled: emailDigests.enabled })
    .from(emailDigests)
    .where(eq(emailDigests.userId, userId));
  return row?.enabled === true;
}

/**
 * Turns the weekly email on (in `locale`) or off. Off keeps the row, and on
 * again keeps when they were last checked, so switching off and on can't send
 * a second email in one week.
 */
export async function setDigest(db: Db, userId: string, on: boolean, locale: Locale) {
  if (!on) {
    await db.update(emailDigests).set({ enabled: false }).where(eq(emailDigests.userId, userId));
    return;
  }
  await db
    .insert(emailDigests)
    .values({ userId, locale, enabled: true })
    .onConflictDoUpdate({ target: emailDigests.userId, set: { locale, enabled: true } });
}

/** Follows a language switch, for someone who gets the email; nothing for anyone else. */
export async function setDigestLocale(db: Db, userId: string, locale: Locale) {
  await db.update(emailDigests).set({ locale }).where(eq(emailDigests.userId, userId));
}

/**
 * What happened in `(since, until]` in the cookbooks `userId` can open, done
 * by anyone else, grouped by cookbook (by name), newest first in each. Empty
 * when there's nothing to tell.
 */
export async function collectDigest(
  db: Db,
  userId: string,
  since: Date,
  until: Date
): Promise<DigestCookbook[]> {
  const readable = canReadCookbookSql(db, userId);
  const [added, cooked, joined] = await Promise.all([
    db
      .select({
        cookbookId: cookbooks.id,
        cookbookName: cookbooks.name,
        at: recipes.createdAt,
        actorName: users.name,
        recipeId: recipes.id,
        recipeTitle: recipes.title,
      })
      .from(recipes)
      .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
      .leftJoin(users, eq(users.id, recipes.createdBy))
      .where(
        and(
          readable,
          gt(recipes.createdAt, since),
          lte(recipes.createdAt, until),
          or(isNull(recipes.createdBy), ne(recipes.createdBy, userId))
        )
      )
      .orderBy(desc(recipes.createdAt))
      .limit(ROWS_PER_KIND),
    db
      .select({
        cookbookId: cookbooks.id,
        cookbookName: cookbooks.name,
        at: cookLogs.createdAt,
        actorName: users.name,
        recipeId: recipes.id,
        recipeTitle: recipes.title,
      })
      .from(cookLogs)
      .innerJoin(recipes, eq(recipes.id, cookLogs.recipeId))
      .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
      .leftJoin(users, eq(users.id, cookLogs.userId))
      .where(
        and(
          readable,
          gt(cookLogs.createdAt, since),
          lte(cookLogs.createdAt, until),
          or(isNull(cookLogs.userId), ne(cookLogs.userId, userId))
        )
      )
      .orderBy(desc(cookLogs.createdAt))
      .limit(ROWS_PER_KIND),
    db
      .select({
        cookbookId: cookbooks.id,
        cookbookName: cookbooks.name,
        at: cookbookMembers.createdAt,
        actorName: users.name,
      })
      .from(cookbookMembers)
      .innerJoin(cookbooks, eq(cookbooks.id, cookbookMembers.cookbookId))
      .innerJoin(users, eq(users.id, cookbookMembers.userId))
      .where(
        and(
          readable,
          gt(cookbookMembers.createdAt, since),
          lte(cookbookMembers.createdAt, until),
          ne(cookbookMembers.userId, userId)
        )
      )
      .orderBy(desc(cookbookMembers.createdAt))
      .limit(ROWS_PER_KIND),
  ]);

  const byCookbook = new Map<string, { name: string; items: DigestItem[] }>();
  const push = (cookbookId: string, name: string, item: DigestItem) => {
    const entry = byCookbook.get(cookbookId) ?? { name, items: [] };
    entry.items.push(item);
    byCookbook.set(cookbookId, entry);
  };
  for (const r of added) {
    push(r.cookbookId, r.cookbookName, {
      kind: 'recipeAdded',
      at: r.at,
      actorName: r.actorName,
      recipeId: r.recipeId,
      recipeTitle: r.recipeTitle,
    });
  }
  for (const r of cooked) {
    push(r.cookbookId, r.cookbookName, {
      kind: 'cooked',
      at: r.at,
      actorName: r.actorName,
      recipeId: r.recipeId,
      recipeTitle: r.recipeTitle,
    });
  }
  for (const r of joined) {
    push(r.cookbookId, r.cookbookName, { kind: 'joined', at: r.at, actorName: r.actorName });
  }

  return [...byCookbook.entries()]
    .map(([id, { name, items }]) => {
      items.sort((a, b) => b.at.getTime() - a.at.getTime());
      return {
        id,
        name,
        items: items.slice(0, ITEMS_PER_COOKBOOK),
        more: Math.max(0, items.length - ITEMS_PER_COOKBOOK),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
