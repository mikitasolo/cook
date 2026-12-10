import 'server-only';
import { and, eq, exists, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbookMembers, cookbooks, type Cookbook } from '@/db/schema';

/**
 * The one place that decides who may do what in a cookbook and everything in
 * it (docs/agents/invariants.md). Routes and actions ask here; they never read
 * membership rows themselves.
 */
export type CookbookRole = 'owner' | 'editor' | 'viewer';

export type CookbookAction =
  /** Open the cookbook, read its recipes and their cook logs. */
  | 'read'
  /** Log a cook and rate it. */
  | 'log'
  /** Add, edit and delete recipes. */
  | 'editRecipes'
  /** Rename or delete the cookbook, manage members and invite links. */
  | 'manage';

const ALLOWED: Record<CookbookAction, readonly CookbookRole[]> = {
  read: ['owner', 'editor', 'viewer'],
  log: ['owner', 'editor', 'viewer'],
  editRecipes: ['owner', 'editor'],
  manage: ['owner'],
};

export function can(role: CookbookRole, action: CookbookAction): boolean {
  return ALLOWED[action].includes(role);
}

export interface CookbookAccess {
  cookbook: Cookbook;
  role: CookbookRole;
}

/**
 * The caller's role in a cookbook, or null when they can't open it, whether
 * it doesn't exist or isn't shared with them: callers answer both the same.
 */
export async function getCookbookAccess(
  db: Db,
  userId: string,
  cookbookId: string
): Promise<CookbookAccess | null> {
  const [row] = await db
    .select({ cookbook: cookbooks, memberRole: cookbookMembers.role })
    .from(cookbooks)
    .leftJoin(
      cookbookMembers,
      and(eq(cookbookMembers.cookbookId, cookbooks.id), eq(cookbookMembers.userId, userId))
    )
    .where(eq(cookbooks.id, cookbookId))
    .limit(1);
  if (!row) return null;
  if (row.cookbook.ownerId === userId) return { cookbook: row.cookbook, role: 'owner' };
  if (row.memberRole) return { cookbook: row.cookbook, role: row.memberRole };
  return null;
}

export type AccessResult =
  | { ok: true; access: CookbookAccess }
  /** Can't open it (or it doesn't exist): answer exactly like "not found". */
  | { ok: false; reason: 'not-found' }
  /** Can open it, but not do this. */
  | { ok: false; reason: 'forbidden' };

/** `getCookbookAccess` plus the permission check for one action. */
export async function authorizeCookbook(
  db: Db,
  userId: string,
  cookbookId: string,
  action: CookbookAction
): Promise<AccessResult> {
  const access = await getCookbookAccess(db, userId, cookbookId);
  if (!access) return { ok: false, reason: 'not-found' };
  if (!can(access.role, action)) return { ok: false, reason: 'forbidden' };
  return { ok: true, access };
}

/**
 * The same `read` decision as `getCookbookAccess`, as a condition on the
 * `cookbooks` table, for a query that must only return rows from cookbooks
 * `userId` can open (search, activity), decided in that query itself: the
 * owner, or anyone with a member row (every member role may read).
 */
export function canReadCookbookSql(db: Db, userId: string): SQL {
  return or(
    eq(cookbooks.ownerId, userId),
    exists(
      db
        .select({ one: sql`1` })
        .from(cookbookMembers)
        .where(
          and(eq(cookbookMembers.cookbookId, cookbooks.id), eq(cookbookMembers.userId, userId))
        )
    )
  ) as SQL;
}

/**
 * The `manage` decision (the owner, by construction one per cookbook) as a
 * condition on the `cookbooks` table, for a write that only the owner may
 * make on someone else's row, decided in that write itself.
 */
export function isCookbookOwnerSql(userId: string): SQL {
  return eq(cookbooks.ownerId, userId);
}
