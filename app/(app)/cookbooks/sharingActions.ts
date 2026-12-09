'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getDb } from '@/db/client';
import { MEMBER_ROLES } from '@/db/schema';
import { authorizeCookbook, getCookbookAccess } from '@/lib/access';
import {
  createInviteLink,
  LIVE_INVITE_CAP,
  liveInviteCount,
  revokeInviteLink,
} from '@/lib/invites';
import { removeMember, setMemberRole } from '@/lib/members';
import { getCurrentUser } from '@/lib/session';

export type SharingResult = { ok: true } | { ok: false; error: string };

const GONE = "This cookbook isn't available any more.";
const OWNER_ONLY = 'Only the owner can do that.';
const roleSchema = z.enum(MEMBER_ROLES);

async function signedInUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  return user.id;
}

async function asOwner(cookbookId: string) {
  const userId = await signedInUserId();
  const db = await getDb();
  const result = await authorizeCookbook(db, userId, cookbookId, 'manage');
  return { db, userId, result };
}

function refresh(cookbookId: string) {
  revalidatePath(`/cookbooks/${cookbookId}`);
  revalidatePath(`/cookbooks/${cookbookId}/people`);
  revalidatePath('/');
}

/** Makes an invite link and answers its token, once. */
export async function createInviteAction(
  cookbookId: string,
  role: unknown
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const { db, userId, result } = await asOwner(cookbookId);
  if (!result.ok) return { ok: false, error: result.reason === 'forbidden' ? OWNER_ONLY : GONE };
  const parsedRole = roleSchema.safeParse(role);
  if (!parsedRole.success) return { ok: false, error: 'Pick what they can do.' };
  if ((await liveInviteCount(db, cookbookId)) >= LIVE_INVITE_CAP) {
    return {
      ok: false,
      error: `A cookbook can have ${LIVE_INVITE_CAP} live links. Revoke one first.`,
    };
  }
  const { token } = await createInviteLink(db, {
    cookbookId,
    role: parsedRole.data,
    createdBy: userId,
  });
  refresh(cookbookId);
  return { ok: true, token };
}

export async function revokeInviteAction(
  cookbookId: string,
  linkId: string
): Promise<SharingResult> {
  const { db, result } = await asOwner(cookbookId);
  if (!result.ok) return { ok: false, error: result.reason === 'forbidden' ? OWNER_ONLY : GONE };
  if (!(await revokeInviteLink(db, cookbookId, linkId)))
    return { ok: false, error: 'That link no longer works.' };
  refresh(cookbookId);
  return { ok: true };
}

export async function changeRoleAction(
  cookbookId: string,
  memberId: string,
  role: unknown
): Promise<SharingResult> {
  const { db, result } = await asOwner(cookbookId);
  if (!result.ok) return { ok: false, error: result.reason === 'forbidden' ? OWNER_ONLY : GONE };
  const parsedRole = roleSchema.safeParse(role);
  if (!parsedRole.success) return { ok: false, error: 'Pick what they can do.' };
  if (!(await setMemberRole(db, cookbookId, memberId, parsedRole.data))) {
    return { ok: false, error: "They're not in this cookbook any more." };
  }
  refresh(cookbookId);
  return { ok: true };
}

export async function removeMemberAction(
  cookbookId: string,
  memberId: string
): Promise<SharingResult> {
  const { db, result } = await asOwner(cookbookId);
  if (!result.ok) return { ok: false, error: result.reason === 'forbidden' ? OWNER_ONLY : GONE };
  if (!(await removeMember(db, cookbookId, memberId))) {
    return { ok: false, error: "They're not in this cookbook any more." };
  }
  refresh(cookbookId);
  return { ok: true };
}

/** A member leaves. The owner can't leave their own cookbook (they can delete it). */
export async function leaveCookbookAction(cookbookId: string): Promise<SharingResult> {
  const userId = await signedInUserId();
  const db = await getDb();
  const access = await getCookbookAccess(db, userId, cookbookId);
  if (!access) return { ok: false, error: GONE };
  if (access.role === 'owner')
    return { ok: false, error: 'The owner can’t leave. You can delete the cookbook instead.' };
  await removeMember(db, cookbookId, userId);
  revalidatePath('/');
  redirect('/');
}
