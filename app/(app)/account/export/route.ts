import { getDb } from '@/db/client';
import { exportAccountData } from '@/lib/account';
import { rateLimit, retryAfterText, userKey } from '@/lib/rateLimit';
import { getCurrentUser } from '@/lib/session';
import { getT } from '@/lib/i18n/server';

/**
 * GET /account/export: the signed-in person's own data as a JSON download
 * (COOK-22). Answers only about the caller; there is no id to ask about anyone
 * else. Plain-text errors, since the browser shows them as a page.
 */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  const t = await getT();
  if (!user) return text(t('account.err.export'), 401);

  const limited = await rateLimit('dataExport', userKey(user.id));
  if (!limited.ok) {
    return text(t('rate.export', { when: retryAfterText(limited.retryAfterSeconds, t) }), 429, {
      'Retry-After': String(limited.retryAfterSeconds),
    });
  }

  const now = new Date();
  const data = await exportAccountData(await getDb(), user.id, now);
  if (!data) return text('Sign in to download your data.', 401);

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="cook-export-${now.toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

function text(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}
