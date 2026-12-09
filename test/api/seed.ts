import { cookbookMembers, cookbooks, users, type MemberRole } from '@/db/schema';
import { testDb } from './../db';

/** Inserts a user with a display name and returns their id. */
export async function seedUser(
  name: string,
  email = `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`
) {
  const [user] = await testDb().insert(users).values({ name, email }).returning();
  return user.id;
}

export async function seedCookbook(ownerId: string, name = 'Family') {
  const [cookbook] = await testDb().insert(cookbooks).values({ ownerId, name }).returning();
  return cookbook.id;
}

export async function addMember(cookbookId: string, userId: string, role: MemberRole) {
  await testDb().insert(cookbookMembers).values({ cookbookId, userId, role });
}

/**
 * A cookbook with one person in every relation to it: its owner, an editor, a
 * viewer, and a stranger it isn't shared with.
 */
export async function seedFamily() {
  const owner = await seedUser('Olga Owner');
  const editor = await seedUser('Eddie Editor');
  const viewer = await seedUser('Vera Viewer');
  const stranger = await seedUser('Sam Stranger');
  const cookbookId = await seedCookbook(owner, 'Family');
  await addMember(cookbookId, editor, 'editor');
  await addMember(cookbookId, viewer, 'viewer');
  return { owner, editor, viewer, stranger, cookbookId };
}
