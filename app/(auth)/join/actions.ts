'use server';

import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getCookbookAccess } from '@/lib/access';
import { joinWithInvite, resolveInvite } from '@/lib/invites';
import { getCurrentUser } from '@/lib/session';
import type { MemberRole } from '@/db/schema';

export type InvitePreview =
  | { status: 'signed-out' }
  | { status: 'invalid' }
  | { status: 'already-in'; cookbookId: string; cookbookName: string }
  | { status: 'ok'; cookbookName: string; inviterName: string | null; role: MemberRole };

/**
 * What an invite link leads to, for the signed-in visitor holding it. The
 * token arrives in the action's body (it lives in the URL fragment), so it
 * never appears in a request URL or log.
 */
export async function previewInviteAction(token: string): Promise<InvitePreview> {
  const user = await getCurrentUser();
  if (!user) return { status: 'signed-out' };
  const db = await getDb();
  const invite = await resolveInvite(db, token);
  if (!invite) return { status: 'invalid' };
  if (await getCookbookAccess(db, user.id, invite.cookbookId)) {
    return {
      status: 'already-in',
      cookbookId: invite.cookbookId,
      cookbookName: invite.cookbookName,
    };
  }
  return {
    status: 'ok',
    cookbookName: invite.cookbookName,
    inviterName: invite.inviterName,
    role: invite.role,
  };
}

/** Joins the cookbook behind a live link, then opens it. */
export async function acceptInviteAction(token: string): Promise<{ error: string }> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in?next=%2Fjoin');
  const db = await getDb();
  const invite = await resolveInvite(db, token);
  if (!invite) return { error: 'This invite link doesn’t work any more. Ask for a new one.' };
  await joinWithInvite(db, invite, user.id);
  revalidatePath('/');
  redirect(`/cookbooks/${invite.cookbookId}` as Route);
}
