import 'server-only';
import { and, asc, count, eq, inArray, ne, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { isLockConflict } from '@/lib/dbErrors';
import {
  cookbookMembers,
  cookbooks,
  cookLogs,
  mealPlanEntries,
  photos,
  recipeMarks,
  recipes,
  users,
  verificationTokens,
  type Recipe,
  type RecipeMarkKind,
} from '@/db/schema';
import { getCookbookAccess } from '@/lib/access';
import { getShoppingList } from '@/lib/shoppingListData';
import { deleteUnattachedPhotosOf, lockPhotoUrlsOfCookbook } from '@/lib/photos/data';

/*
 * Account export and deletion (COOK-22).
 *
 * Export: the person's own data, for them alone: their profile (their own
 * email included), the cookbooks they own with every recipe and cook log
 * entry, what they added to cookbooks they're a member of, and their own
 * marks, meal plan and shopping list. Other people appear by display name
 * only, never by email.
 *
 * Deletion: the cookbooks they own go (for everyone they're shared with, as
 * deleting a cookbook does), with their files; memberships, sessions, marks,
 * meal plan and shopping list go with the user row (ON DELETE CASCADE).
 * Recipes and log entries they added to other people's cookbooks stay, as
 * they do when someone leaves, with the author nulled (ON DELETE SET NULL) so they show as "Someone". Uploads they
 * never saved onto anything are deleted with their files.
 */

/** A cookbook the person owns, and how many people it's shared with. */
export interface OwnedCookbook {
  id: string;
  name: string;
  memberCount: number;
}

export async function listOwnedCookbooks(db: Db, userId: string): Promise<OwnedCookbook[]> {
  return db
    .select({ id: cookbooks.id, name: cookbooks.name, memberCount: count(cookbookMembers.userId) })
    .from(cookbooks)
    .leftJoin(cookbookMembers, eq(cookbookMembers.cookbookId, cookbooks.id))
    .where(eq(cookbooks.ownerId, userId))
    .groupBy(cookbooks.id)
    .orderBy(asc(cookbooks.name));
}

export interface ExportedLogEntry {
  cookedOn: string;
  rating: number | null;
  notes: string | null;
  photos: string[];
  createdAt: string;
}

export interface ExportedRecipe {
  title: string;
  description: string | null;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  ingredients: Recipe['ingredients'];
  steps: Recipe['steps'];
  notes: string | null;
  sourceUrl: string | null;
  tags: string[];
  photos: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AccountExport {
  format: 'cook-export';
  version: 1;
  exportedAt: string;
  profile: { name: string | null; email: string; createdAt: string };
  /** Cookbooks you own: every recipe, and every cook logged on it (by anyone, named). */
  ownedCookbooks: {
    name: string;
    createdAt: string;
    recipes: (ExportedRecipe & {
      cookLog: (ExportedLogEntry & { cook: string; byYou: boolean })[];
    })[];
  }[];
  /** Recipes you added to cookbooks you're a member of. */
  recipesInSharedCookbooks: (ExportedRecipe & { cookbook: string })[];
  /**
   * Cooks you logged in other people's cookbooks. The recipe and cookbook are
   * named only while you can still open the cookbook (null after you've left).
   */
  cookLogInOtherCookbooks: (ExportedLogEntry & {
    cookbook: string | null;
    recipe: string | null;
  })[];
  /** Your own favorites and "want to cook" marks, on recipes in cookbooks you can still open. */
  marks: { recipeId: string; recipe: string; cookbook: string; kind: RecipeMarkKind }[];
  /**
   * Meals you planned, private or shared with a cookbook, on recipes in
   * cookbooks you can still open. Meals other people shared aren't yours.
   */
  mealPlan: {
    day: string;
    recipeId: string;
    recipe: string;
    cookbook: string;
    /** Shared with everyone in the cookbook, rather than just you. */
    shared: boolean;
    /** Logged from the plan ("Cooked it"); for a shared meal, by anyone in the cookbook. */
    cooked: boolean;
  }[];
  /** Your shopping list, line by line, as you see it. */
  shoppingList: {
    name: string;
    quantity: string | null;
    unit: string | null;
    note: string | null;
    checked: boolean;
    from: string[];
  }[];
}

const iso = (date: Date) => date.toISOString();

function exportRecipe(recipe: Recipe, photoUrls: string[]): ExportedRecipe {
  return {
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    notes: recipe.notes,
    sourceUrl: recipe.sourceUrl,
    tags: recipe.tags,
    photos: photoUrls,
    createdAt: iso(recipe.createdAt),
    updatedAt: iso(recipe.updatedAt),
  };
}

/** Photo URLs, in order, keyed by recipe id and by log entry id. */
async function photoUrls(db: Db, recipeIds: string[], logIds: string[]) {
  const byRecipe = new Map<string, string[]>();
  const byLog = new Map<string, string[]>();
  if (recipeIds.length === 0 && logIds.length === 0) return { byRecipe, byLog };
  const parents = [
    ...(recipeIds.length ? [inArray(photos.recipeId, recipeIds)] : []),
    ...(logIds.length ? [inArray(photos.cookLogId, logIds)] : []),
  ];
  const rows = await db
    .select({ url: photos.url, recipeId: photos.recipeId, cookLogId: photos.cookLogId })
    .from(photos)
    .where(or(...parents))
    .orderBy(asc(photos.position));
  for (const row of rows) {
    if (row.recipeId) byRecipe.set(row.recipeId, [...(byRecipe.get(row.recipeId) ?? []), row.url]);
    if (row.cookLogId) byLog.set(row.cookLogId, [...(byLog.get(row.cookLogId) ?? []), row.url]);
  }
  return { byRecipe, byLog };
}

/** Everything to hand the person about themselves; null when the account is gone. */
export async function exportAccountData(
  db: Db,
  userId: string,
  now = new Date()
): Promise<AccountExport | null> {
  const [user] = await db
    .select({ name: users.name, email: users.email, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) return null;

  const owned = await db
    .select({ id: cookbooks.id, name: cookbooks.name, createdAt: cookbooks.createdAt })
    .from(cookbooks)
    .where(eq(cookbooks.ownerId, userId))
    .orderBy(asc(cookbooks.name));
  const ownedIds = owned.map((cookbook) => cookbook.id);
  const ownedRecipes = ownedIds.length
    ? await db
        .select()
        .from(recipes)
        .where(inArray(recipes.cookbookId, ownedIds))
        .orderBy(asc(recipes.title))
    : [];
  const ownedLogs = ownedRecipes.length
    ? await db
        .select({
          id: cookLogs.id,
          recipeId: cookLogs.recipeId,
          userId: cookLogs.userId,
          cookedOn: cookLogs.cookedOn,
          rating: cookLogs.rating,
          notes: cookLogs.notes,
          createdAt: cookLogs.createdAt,
          // The display name only: never another person's email.
          cookName: users.name,
        })
        .from(cookLogs)
        .leftJoin(users, eq(users.id, cookLogs.userId))
        .where(
          inArray(
            cookLogs.recipeId,
            ownedRecipes.map((recipe) => recipe.id)
          )
        )
        .orderBy(asc(cookLogs.cookedOn), asc(cookLogs.createdAt))
    : [];

  // What they added to cookbooks they don't own.
  const elsewhereRecipes = await db
    .select({ recipe: recipes })
    .from(recipes)
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(and(eq(recipes.createdBy, userId), ne(cookbooks.ownerId, userId)))
    .orderBy(asc(recipes.title));
  const elsewhereLogs = await db
    .select({
      id: cookLogs.id,
      cookedOn: cookLogs.cookedOn,
      rating: cookLogs.rating,
      notes: cookLogs.notes,
      createdAt: cookLogs.createdAt,
      cookbookId: recipes.cookbookId,
      recipeTitle: recipes.title,
    })
    .from(cookLogs)
    .innerJoin(recipes, eq(recipes.id, cookLogs.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(and(eq(cookLogs.userId, userId), ne(cookbooks.ownerId, userId)))
    .orderBy(asc(cookLogs.cookedOn), asc(cookLogs.createdAt));

  // Only their own marks (they're private to each person).
  const ownMarks = await db
    .select({
      recipeId: recipes.id,
      recipe: recipes.title,
      cookbookId: recipes.cookbookId,
      kind: recipeMarks.kind,
    })
    .from(recipeMarks)
    .innerJoin(recipes, eq(recipes.id, recipeMarks.recipeId))
    .where(eq(recipeMarks.userId, userId))
    .orderBy(asc(recipes.title), asc(recipeMarks.kind));

  // Only the meals they planned themselves, private or shared.
  const ownPlan = await db
    .select({
      day: mealPlanEntries.day,
      recipeId: recipes.id,
      recipe: recipes.title,
      cookbookId: recipes.cookbookId,
      sharedWith: mealPlanEntries.cookbookId,
      cookLogId: mealPlanEntries.cookLogId,
    })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .where(eq(mealPlanEntries.userId, userId))
    .orderBy(asc(mealPlanEntries.day), asc(mealPlanEntries.createdAt), asc(recipes.title));

  // Their own list only: it holds ingredient text, never a recipe id.
  const shopping = await getShoppingList(db, userId);

  // A cookbook they've left is named only while they can still open it.
  const openable = new Map<string, string>();
  const elsewhereCookbookIds = new Set([
    ...elsewhereRecipes.map(({ recipe }) => recipe.cookbookId),
    ...elsewhereLogs.map((log) => log.cookbookId),
    ...ownMarks.map((mark) => mark.cookbookId),
    ...ownPlan.map((entry) => entry.cookbookId),
  ]);
  await Promise.all(
    [...elsewhereCookbookIds].map(async (cookbookId) => {
      const access = await getCookbookAccess(db, userId, cookbookId);
      if (access) openable.set(cookbookId, access.cookbook.name);
    })
  );
  const sharedRecipes = elsewhereRecipes
    .map(({ recipe }) => recipe)
    .filter((recipe) => openable.has(recipe.cookbookId));

  const { byRecipe, byLog } = await photoUrls(
    db,
    [...ownedRecipes, ...sharedRecipes].map((recipe) => recipe.id),
    [...ownedLogs, ...elsewhereLogs].map((log) => log.id)
  );
  const logEntry = (log: {
    id: string;
    cookedOn: string;
    rating: number | null;
    notes: string | null;
    createdAt: Date;
  }): ExportedLogEntry => ({
    cookedOn: log.cookedOn,
    rating: log.rating,
    notes: log.notes,
    photos: byLog.get(log.id) ?? [],
    createdAt: iso(log.createdAt),
  });

  return {
    format: 'cook-export',
    version: 1,
    exportedAt: iso(now),
    profile: { name: user.name, email: user.email, createdAt: iso(user.createdAt) },
    ownedCookbooks: owned.map((cookbook) => ({
      name: cookbook.name,
      createdAt: iso(cookbook.createdAt),
      recipes: ownedRecipes
        .filter((recipe) => recipe.cookbookId === cookbook.id)
        .map((recipe) => ({
          ...exportRecipe(recipe, byRecipe.get(recipe.id) ?? []),
          cookLog: ownedLogs
            .filter((log) => log.recipeId === recipe.id)
            .map((log) => ({
              ...logEntry(log),
              cook: log.cookName?.trim() || 'Someone',
              byYou: log.userId === userId,
            })),
        })),
    })),
    recipesInSharedCookbooks: sharedRecipes.map((recipe) => ({
      cookbook: openable.get(recipe.cookbookId)!,
      ...exportRecipe(recipe, byRecipe.get(recipe.id) ?? []),
    })),
    cookLogInOtherCookbooks: elsewhereLogs.map((log) => {
      const cookbook = openable.get(log.cookbookId) ?? null;
      return {
        cookbook,
        recipe: cookbook === null ? null : log.recipeTitle,
        ...logEntry(log),
      };
    }),
    marks: ownMarks
      .filter((mark) => openable.has(mark.cookbookId))
      .map((mark) => ({
        recipeId: mark.recipeId,
        recipe: mark.recipe,
        cookbook: openable.get(mark.cookbookId)!,
        kind: mark.kind,
      })),
    mealPlan: ownPlan
      .filter((entry) => openable.has(entry.cookbookId))
      .map((entry) => ({
        day: entry.day,
        recipeId: entry.recipeId,
        recipe: entry.recipe,
        cookbook: openable.get(entry.cookbookId)!,
        shared: entry.sharedWith !== null,
        cooked: entry.cookLogId !== null,
      })),
    shoppingList: shopping.items.map(({ name, quantity, unit, note, checked, from }) => ({
      name,
      quantity,
      unit,
      note,
      checked,
      from,
    })),
  };
}

/** Runs of the deleting transaction before a lost lock race is reported. */
const DELETE_ATTEMPTS = 3;

/**
 * Deletes the account in one transaction; answers the files to free once it
 * has committed, or null when the account was already gone. A transaction
 * that loses a deadlock to a concurrent save runs again.
 */
export async function deleteAccount(db: Db, userId: string): Promise<{ files: string[] } | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction((tx) => deleteAccountIn(tx, userId));
    } catch (error) {
      if (attempt >= DELETE_ATTEMPTS || !isLockConflict(error)) throw error;
    }
  }
}

/**
 * Lock order, the same as a save's (its cookbook or recipe, then the user its
 * foreign keys name), so the two don't deadlock in the usual case:
 *
 * 1. Each owned cookbook is locked with everything in it and its files are
 *    collected, as deleting one cookbook does: a save in it either commits
 *    first (and its photos are collected) or waits and then finds it gone.
 * 2. The user row is locked. Every later insert naming this person as a
 *    cookbook's owner or a photo's uploader waits on it (its foreign-key
 *    check) and fails once the row is gone.
 * 3. Cookbooks they made between 1 and 2 (committed, so now visible) are
 *    locked and collected too.
 */
async function deleteAccountIn(tx: Db, userId: string): Promise<{ files: string[] } | null> {
  const files: string[] = [];
  const locked = new Set<string>();
  const lockOwned = async () => {
    const owned = await tx
      .select({ id: cookbooks.id })
      .from(cookbooks)
      .where(eq(cookbooks.ownerId, userId));
    for (const { id } of owned) {
      if (locked.has(id)) continue;
      locked.add(id);
      files.push(...(await lockPhotoUrlsOfCookbook(tx, id)));
    }
  };

  await lockOwned();
  const [user] = await tx
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .for('update');
  if (!user) return null;
  await lockOwned();

  if (locked.size) await tx.delete(cookbooks).where(inArray(cookbooks.id, [...locked]));
  files.push(...(await deleteUnattachedPhotosOf(tx, userId)));

  // Pending sign-in links for the address go too.
  await tx.delete(verificationTokens).where(eq(verificationTokens.identifier, user.email));
  // Sessions, OAuth links and memberships cascade; what they added to other
  // people's cookbooks (recipes, log entries, attached photos) keeps its row
  // with the author set to null.
  await tx.delete(users).where(eq(users.id, userId));
  return { files };
}
