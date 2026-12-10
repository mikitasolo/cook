import { getDb } from '@/db/client';
import { authorizeCron } from '@/lib/cronAuth';
import { runWeeklyDigest } from '@/lib/digest/run';
import { sendEmail } from '@/lib/email/send';

export const dynamic = 'force-dynamic';
/** Emails go one after another; a family's worth fits with room to spare. */
export const maxDuration = 300;

/**
 * Weekly (vercel.json, Sunday morning): the email of activity in shared
 * cookbooks, to everyone who turned it on (COOK-31). Off (404) when
 * `CRON_SECRET` is unset; 401 without the right bearer token. Logs counts
 * only: no address, name, id or token.
 */
export async function GET(request: Request) {
  const auth = authorizeCron(request);
  if (auth === 'off') return new Response(null, { status: 404 });
  if (auth === 'denied') return new Response(null, { status: 401 });

  // Vercel's system variable: the project's production domain (its custom
  // domain when it has one), where people are signed in. Locally, the caller's.
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const origin = production ? `https://${production}` : new URL(request.url).origin;
  const result = await runWeeklyDigest(await getDb(), { origin, send: sendEmail });
  console.info(
    `weekly_digest checked=${result.checked} sent=${result.sent} failed=${result.failed}`
  );
  return Response.json(result);
}
