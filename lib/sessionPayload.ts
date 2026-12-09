import type { Session } from 'next-auth';

interface UserRow {
  id?: string | null;
  name?: string | null;
  image?: string | null;
}

/**
 * The session as the app and the browser see it: id, display name and image.
 * Built from scratch so nothing else on the row (the email above all) can leak.
 */
export function sessionPayload(user: UserRow, expires: Date | string): Session {
  return {
    user: { id: user.id ?? '', name: user.name ?? null, image: user.image ?? null },
    expires: (expires instanceof Date ? expires.toISOString() : expires) as Session['expires'],
  };
}
