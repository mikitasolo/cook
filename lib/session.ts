import 'server-only';
import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';

export interface CurrentUser {
  id: string;
  name: string | null;
  image: string | null;
}

/** The signed-in person, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth();
  return session?.user?.id ? session.user : null;
}

/**
 * For app pages: the signed-in person with a display name. Signed out → the
 * sign-in page, coming back to `path` afterwards; no name yet → the welcome
 * page first.
 */
export async function requireUser(path: string): Promise<CurrentUser & { name: string }> {
  const user = await getCurrentUser();
  const next = encodeURIComponent(path);
  if (!user) redirect(`/sign-in?next=${next}` as Route);
  if (!user.name) redirect(`/welcome?next=${next}` as Route);
  return { ...user, name: user.name };
}
