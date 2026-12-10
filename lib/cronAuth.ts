import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Who may run a cron route: Vercel Cron sends `Authorization: Bearer
 * <CRON_SECRET>`. Answers `off` when `CRON_SECRET` is unset (the route then
 * 404s; it never runs unguarded), `denied` for a missing or wrong header, and
 * `ok` otherwise. Both sides are hashed before a constant-time compare, so
 * neither the secret's bytes nor its length leak through timing.
 */
export type CronAuth = 'ok' | 'denied' | 'off';

export function authorizeCron(request: Request): CronAuth {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim()) return 'off';
  const match = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '');
  if (!match) return 'denied';
  return timingSafeEqual(digest(match[1]), digest(secret)) ? 'ok' : 'denied';
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
