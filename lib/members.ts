import 'server-only';
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbookMembers, cookbooks, users, type MemberRole } from '@/db/schema';
import type { CookbookRole } from './access';

export interface Person {
  userId: string;
  /** Display name only: members never see each other's emails. */
  name: string | null;
  role: CookbookRole;
}

/** Everyone in a cookbook: the owner first, then members by name. */
export async function listPeople(db: Db, cookbookId: string): Promise<Person[]> {
  const [owner] = await db
    .select({ userId: users.id, name: users.name })
    .from(cookbooks)
    .innerJoin(users, eq(users.id, cookbooks.ownerId))
    .where(eq(cookbooks.id, cookbookId));
  const members = await db
    .select({ userId: users.id, name: users.name, role: cookbookMembers.role })
    .from(cookbookMembers)
    .innerJoin(users, eq(users.id, cookbookMembers.userId))
    .where(eq(cookbookMembers.cookbookId, cookbookId))
    .orderBy(asc(users.name));
  return [...(owner ? [{ ...owner, role: 'owner' as const }] : []), ...members];
}

/** Changes a member's role; the owner isn't a member row, so this can never touch them. */
export async function setMemberRole(db: Db, cookbookId: string, userId: string, role: MemberRole) {
  const updated = await db
    .update(cookbookMembers)
    .set({ role })
    .where(and(eq(cookbookMembers.cookbookId, cookbookId), eq(cookbookMembers.userId, userId)))
    .returning({ userId: cookbookMembers.userId });
  return updated.length > 0;
}

/** Takes someone out of a cookbook (removed, or leaving). Their recipes and cook log stay. */
export async function removeMember(db: Db, cookbookId: string, userId: string) {
  const removed = await db
    .delete(cookbookMembers)
    .where(and(eq(cookbookMembers.cookbookId, cookbookId), eq(cookbookMembers.userId, userId)))
    .returning({ userId: cookbookMembers.userId });
  return removed.length > 0;
}
