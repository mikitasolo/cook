'use server';

import type { Route } from 'next';
import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { users } from '@/db/schema';
import { displayNameSchema } from '@/lib/displayName';
import { safeNextPath } from '@/lib/safeRedirect';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser } from '@/lib/session';

export type WelcomeState = { error: string | null };

/** Sets the signed-in person's display name, then carries on to where they were going. */
export async function saveDisplayName(
  _previous: WelcomeState,
  formData: FormData
): Promise<WelcomeState> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');

  const t = await getT();
  const parsed = displayNameSchema.safeParse(String(formData.get('name') ?? ''));
  if (!parsed.success) return { error: t.text(parsed.error.issues[0]?.message ?? 'Enter a name') };

  const db = await getDb();
  await db.update(users).set({ name: parsed.data }).where(eq(users.id, user.id));
  redirect(safeNextPath(formData.get('next')) as Route);
}
