import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { and, asc, count, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbookMembers, cookbooks, inviteLinks, users, type MemberRole } from '@/db/schema';

/** How long a link works, and how many live links one cookbook may have. */
export const INVITE_TTL_DAYS = 14;
export const LIVE_INVITE_CAP = 10;

/**
 * 24 random bytes → 32 base64url characters (192 bits). The token goes only to
 * the owner who made it, travels in the URL fragment (never sent to a server,
 * so never in request logs), and is stored only as its SHA-256.
 */
export function generateInviteToken(): string {
  return randomBytes(24).toString('base64url');
}

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Checked before any query: anything else is a dead link without touching the database. */
export function isInviteTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value);
}

export interface ResolvedInvite {
  linkId: string;
  cookbookId: string;
  cookbookName: string;
  ownerId: string;
  role: MemberRole;
  /** Display name of whoever made the link (the owner), never an email. */
  inviterName: string | null;
}

/**
 * The live link behind a token, or null: malformed, unknown, revoked, expired
 * and deleted-cookbook links are all the same null, so a dead link reveals
 * nothing about why.
 */
export async function resolveInvite(
  db: Db,
  token: unknown,
  now = new Date()
): Promise<ResolvedInvite | null> {
  if (!isInviteTokenFormat(token)) return null;
  const [row] = await db
    .select({
      linkId: inviteLinks.id,
      cookbookId: cookbooks.id,
      cookbookName: cookbooks.name,
      ownerId: cookbooks.ownerId,
      role: inviteLinks.role,
      inviterName: users.name,
    })
    .from(inviteLinks)
    .innerJoin(cookbooks, eq(cookbooks.id, inviteLinks.cookbookId))
    .leftJoin(users, eq(users.id, inviteLinks.createdBy))
    .where(
      and(
        eq(inviteLinks.tokenHash, hashInviteToken(token)),
        isNull(inviteLinks.revokedAt),
        gt(inviteLinks.expiresAt, now)
      )
    )
    .limit(1);
  return row ?? null;
}

export async function liveInviteCount(db: Db, cookbookId: string, now = new Date()) {
  const [row] = await db
    .select({ n: count() })
    .from(inviteLinks)
    .where(
      and(
        eq(inviteLinks.cookbookId, cookbookId),
        isNull(inviteLinks.revokedAt),
        gt(inviteLinks.expiresAt, now)
      )
    );
  return row.n;
}

/** Makes a link and answers its token: the only time the token exists outside a hash. */
export async function createInviteLink(
  db: Db,
  {
    cookbookId,
    role,
    createdBy,
    now = new Date(),
  }: { cookbookId: string; role: MemberRole; createdBy: string; now?: Date }
) {
  const token = generateInviteToken();
  const [link] = await db
    .insert(inviteLinks)
    .values({
      cookbookId,
      role,
      createdBy,
      tokenHash: hashInviteToken(token),
      createdAt: now,
      expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
    })
    .returning();
  return { link, token };
}

export interface LiveInvite {
  id: string;
  role: MemberRole;
  createdAt: Date;
  expiresAt: Date;
}

export async function listLiveInvites(
  db: Db,
  cookbookId: string,
  now = new Date()
): Promise<LiveInvite[]> {
  return db
    .select({
      id: inviteLinks.id,
      role: inviteLinks.role,
      createdAt: inviteLinks.createdAt,
      expiresAt: inviteLinks.expiresAt,
    })
    .from(inviteLinks)
    .where(
      and(
        eq(inviteLinks.cookbookId, cookbookId),
        isNull(inviteLinks.revokedAt),
        gt(inviteLinks.expiresAt, now)
      )
    )
    .orderBy(asc(inviteLinks.createdAt));
}

/** Revokes a live link of this cookbook; answers whether one was revoked. */
export async function revokeInviteLink(
  db: Db,
  cookbookId: string,
  linkId: string
): Promise<boolean> {
  const revoked = await db
    .update(inviteLinks)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(inviteLinks.id, linkId),
        eq(inviteLinks.cookbookId, cookbookId),
        isNull(inviteLinks.revokedAt)
      )
    )
    .returning({ id: inviteLinks.id });
  return revoked.length > 0;
}

/**
 * Adds the person as a member with the link's role. Someone already in the
 * cookbook keeps the role they have: a link never changes an existing role,
 * and never makes anyone an owner.
 */
export async function joinWithInvite(
  db: Db,
  invite: ResolvedInvite,
  userId: string
): Promise<'joined' | 'already-in'> {
  if (invite.ownerId === userId) return 'already-in';
  const inserted = await db
    .insert(cookbookMembers)
    .values({ cookbookId: invite.cookbookId, userId, role: invite.role })
    .onConflictDoNothing()
    .returning({ userId: cookbookMembers.userId });
  return inserted.length > 0 ? 'joined' : 'already-in';
}
