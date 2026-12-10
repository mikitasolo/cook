import 'server-only';
import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { emailDigests, users } from '@/db/schema';
import type { RenderedEmail } from '@/lib/email/signInEmail';
import { isLocale, DEFAULT_LOCALE } from '@/lib/i18n/config';
import { collectDigest } from './data';
import { digestEmail } from './email';
import { unsubscribeToken } from './token';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A digest covers at most the last week, even for someone just turned on or skipped a week. */
export const DIGEST_WINDOW_MS = 7 * DAY_MS;
/**
 * Someone checked less than this long ago isn't due: a second run in the same
 * week (a retry, a manual call) finds them claimed, while next week's run,
 * however late Vercel starts it, finds them due.
 */
export const DIGEST_DUE_AFTER_MS = 6 * DAY_MS;
/** People checked per run, longest-waiting first; the rest are next in line. */
export const DIGEST_BATCH = 200;

export interface DigestRunResult {
  checked: number;
  sent: number;
  failed: number;
}

/**
 * One weekly run (the cron route): for each person who turned the email on
 * and is due, claim them (a compare-and-set on `last_checked_at`, so two runs
 * at once can't both send), gather what others did in their cookbooks since
 * they were last checked, and send it if there's anything. A quiet week sends
 * nothing. A send that fails puts their claim back, so the next run retries.
 */
export async function runWeeklyDigest(
  db: Db,
  {
    origin,
    send,
    now = new Date(),
  }: { origin: string; send: (to: string, email: RenderedEmail) => Promise<void>; now?: Date }
): Promise<DigestRunResult> {
  const dueBefore = new Date(now.getTime() - DIGEST_DUE_AFTER_MS);
  const due = await db
    .select({
      userId: emailDigests.userId,
      locale: emailDigests.locale,
      lastCheckedAt: emailDigests.lastCheckedAt,
    })
    .from(emailDigests)
    .where(
      and(
        eq(emailDigests.enabled, true),
        or(isNull(emailDigests.lastCheckedAt), lt(emailDigests.lastCheckedAt, dueBefore))
      )
    )
    .orderBy(sql`${emailDigests.lastCheckedAt} asc nulls first`, asc(emailDigests.userId))
    .limit(DIGEST_BATCH);

  const result: DigestRunResult = { checked: 0, sent: 0, failed: 0 };
  for (const person of due) {
    const sameClaim = (value: Date | null) =>
      value === null ? isNull(emailDigests.lastCheckedAt) : eq(emailDigests.lastCheckedAt, value);
    const [claimed] = await db
      .update(emailDigests)
      .set({ lastCheckedAt: now })
      .where(
        and(
          eq(emailDigests.userId, person.userId),
          eq(emailDigests.enabled, true),
          sameClaim(person.lastCheckedAt)
        )
      )
      .returning({ userId: emailDigests.userId });
    if (!claimed) continue; // Another run has them, or they turned it off.
    result.checked++;

    try {
      const outcome = await digestOne(db, person, now, origin, send);
      if (outcome === 'sent') result.sent++;
    } catch {
      // A failed read or send (sendEmail has logged what it safely can):
      // give the claim back so the next run retries, and go on to the next.
      result.failed++;
      try {
        await db
          .update(emailDigests)
          .set({ lastCheckedAt: person.lastCheckedAt })
          .where(and(eq(emailDigests.userId, person.userId), eq(emailDigests.lastCheckedAt, now)));
      } catch {
        // The database is failing too; they wait a week.
      }
    }
  }
  return result;
}

async function digestOne(
  db: Db,
  person: { userId: string; locale: string; lastCheckedAt: Date | null },
  now: Date,
  origin: string,
  send: (to: string, email: RenderedEmail) => Promise<void>
): Promise<'sent' | 'quiet' | 'gone'> {
  const windowStart = new Date(now.getTime() - DIGEST_WINDOW_MS);
  const since =
    person.lastCheckedAt && person.lastCheckedAt > windowStart ? person.lastCheckedAt : windowStart;
  const cookbooks = await collectDigest(db, person.userId, since, now);
  if (cookbooks.length === 0) return 'quiet';

  // Re-read just before sending: someone who turned it off (or deleted their
  // account) since the claim, or whom another run has claimed since, gets
  // nothing from this one.
  const [recipient] = await db
    .select({ email: users.email })
    .from(emailDigests)
    .innerJoin(users, eq(users.id, emailDigests.userId))
    .where(
      and(
        eq(emailDigests.userId, person.userId),
        eq(emailDigests.enabled, true),
        eq(emailDigests.lastCheckedAt, now)
      )
    );
  if (!recipient) return 'gone';

  const locale = isLocale(person.locale) ? person.locale : DEFAULT_LOCALE;
  const unsubscribeUrl = `${origin}/unsubscribe#${unsubscribeToken(person.userId)}`;
  await send(recipient.email, digestEmail(locale, cookbooks, origin, unsubscribeUrl));
  return 'sent';
}
