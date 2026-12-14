import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbookMembers, cookLogs, emailDigests, recipes, users } from '@/db/schema';
import type { RenderedEmail } from '@/lib/email/signInEmail';
import { setupTestDb, testDb } from '../db';
import { addMember, seedCookbook, seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const cookieJar = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => cookieJar }));
const locale = vi.hoisted(() => ({ value: 'en' as 'en' | 'ru' }));
vi.mock('@/lib/i18n/server', () => ({ getLocale: async () => locale.value }));
vi.mock('@/lib/auth', () => ({ signOut: vi.fn() }));
const sendEmail = vi.hoisted(() => vi.fn());
vi.mock('@/lib/email/send', () => ({ sendEmail }));
const beforeCollect = vi.hoisted(() => ({ hook: null as null | (() => Promise<void>) }));
vi.mock('@/lib/digest/data', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/digest/data')>();
  return {
    ...real,
    collectDigest: (async (...args) => {
      await beforeCollect.hook?.();
      return real.collectDigest(...args);
    }) as typeof real.collectDigest,
  };
});

const { collectDigest, isDigestOn, setDigest } = await import('@/lib/digest/data');
const { runWeeklyDigest } = await import('@/lib/digest/run');
const { unsubscribeToken } = await import('@/lib/digest/token');
const { setDigestAction } = await import('@/app/(app)/account/actions');
const { unsubscribeAction } = await import('@/app/(auth)/unsubscribe/actions');
const { setLocaleAction } = await import('@/app/actions');
const { GET } = await import('@/app/api/cron/weekly-digest/route');
const { removeMember } = await import('@/lib/members');

setupTestDb();

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date('2026-12-13T07:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const SECRET = 'cron-secret-for-tests';

beforeEach(() => {
  currentUser.mockReset();
  sendEmail.mockReset().mockResolvedValue(undefined);
  locale.value = 'en';
  beforeCollect.hook = null;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function addRecipe(cookbookId: string, createdBy: string | null, title: string, at: Date) {
  const [row] = await testDb()
    .insert(recipes)
    .values({ cookbookId, createdBy, title, createdAt: at })
    .returning();
  return row.id;
}

async function logCook(recipeId: string, userId: string, at: Date) {
  await testDb()
    .insert(cookLogs)
    .values({ recipeId, userId, cookedOn: '2026-12-10', notes: 'secret note', createdAt: at });
}

async function turnOn(userId: string, lang: 'en' | 'ru' = 'en', lastCheckedAt: Date | null = null) {
  await testDb().insert(emailDigests).values({ userId, locale: lang, lastCheckedAt });
}

const sentTo = () => sendEmail.mock.calls.map(([to]) => to as string);
const sentEmail = (i = 0) => sendEmail.mock.calls[i][1] as RenderedEmail;
const run = (now = NOW) =>
  runWeeklyDigest(testDb(), { origin: 'https://cook.test', send: sendEmail, now });

describe('collectDigest', () => {
  it('reports what others did in the week, by display name, to everyone who can open the cookbook', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const soup = await addRecipe(cookbookId, editor, 'Borscht', ago(2 * DAY));
    await logCook(soup, viewer, ago(DAY));

    for (const reader of [owner, editor, viewer]) {
      const digest = await collectDigest(testDb(), reader, ago(7 * DAY), NOW);
      expect(digest).toHaveLength(1);
      expect(digest[0].name).toBe('Family');
      const lines = digest[0].items.map((item) => `${item.kind}:${item.actorName}`);
      // Never their own doing.
      if (reader !== editor) expect(lines).toContain('recipeAdded:Eddie Editor');
      else expect(lines).not.toContain('recipeAdded:Eddie Editor');
      if (reader !== viewer) expect(lines).toContain('cooked:Vera Viewer');
      else expect(lines).not.toContain('cooked:Vera Viewer');
    }
  });

  it('tells a stranger nothing about a cookbook they cannot open', async () => {
    const { editor, stranger, cookbookId } = await seedFamily();
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    expect(await collectDigest(testDb(), stranger, ago(7 * DAY), NOW)).toEqual([]);
  });

  it('tells someone removed from the cookbook nothing more', async () => {
    const { viewer, editor, cookbookId } = await seedFamily();
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    await removeMember(testDb(), cookbookId, viewer);
    expect(await collectDigest(testDb(), viewer, ago(7 * DAY), NOW)).toEqual([]);
  });

  it('reads only the window, and names someone whose account is gone "Someone"', async () => {
    const { owner, cookbookId } = await seedFamily();
    await addRecipe(cookbookId, null, 'Kept', ago(DAY));
    await addRecipe(cookbookId, null, 'Too old', ago(8 * DAY));
    await addRecipe(cookbookId, null, 'Not yet', new Date(NOW.getTime() + HOUR));
    const [cookbook] = await collectDigest(testDb(), owner, ago(7 * DAY), NOW);
    const added = cookbook.items.filter((i) => i.kind === 'recipeAdded');
    expect(added.map((i) => 'recipeTitle' in i && i.recipeTitle)).toEqual(['Kept']);
    expect(added[0].actorName).toBeNull();
  });

  it('reports who joined, and never carries an email or a log note', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const newcomer = await seedUser('Nina New');
    await addMember(cookbookId, newcomer, 'viewer');
    // regression: the join took the database's real clock while NOW is pinned,
    // so from 13 Dec 2026 on it fell after the window and the test failed (COOK-50).
    await testDb()
      .update(cookbookMembers)
      .set({ createdAt: ago(2 * DAY) })
      .where(eq(cookbookMembers.userId, newcomer));
    const soup = await addRecipe(cookbookId, owner, 'Borscht', ago(DAY));
    await logCook(soup, newcomer, ago(HOUR));
    const digest = await collectDigest(testDb(), viewer, ago(7 * DAY), NOW);
    const json = JSON.stringify(digest);
    expect(json).toContain('Nina New');
    expect(json).not.toContain('@example.com');
    expect(json).not.toContain('secret note');
    expect(digest[0].items.some((i) => i.kind === 'joined' && i.actorName === 'Nina New')).toBe(
      true
    );
  });

  it('caps the lines per cookbook and counts the rest', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    // Long enough ago that the seeded members' joining is outside the window.
    await testDb()
      .update(cookbookMembers)
      .set({ createdAt: ago(30 * DAY) });
    for (let i = 0; i < 12; i++) await addRecipe(cookbookId, editor, `R${i}`, ago(HOUR * (i + 1)));
    const [cookbook] = await collectDigest(testDb(), owner, ago(7 * DAY), NOW);
    expect(cookbook.items.map((i) => i.kind === 'recipeAdded' && i.recipeTitle)).toEqual([
      'R0',
      'R1',
      'R2',
      'R3',
      'R4',
      'R5',
      'R6',
      'R7',
    ]);
    expect(cookbook.more).toBe(4);
  });
});

describe('runWeeklyDigest', () => {
  it('sends nothing to anyone who has not turned it on (off by default)', async () => {
    const { editor, cookbookId } = await seedFamily();
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    expect(await run()).toEqual({ checked: 0, sent: 0, failed: 0 });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('sends one email to each person who turned it on, only when something happened', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const quiet = await seedUser('Quinn Quiet');
    await seedCookbook(quiet, 'Mine');
    await Promise.all([turnOn(owner), turnOn(viewer), turnOn(quiet)]);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));

    expect(await run()).toEqual({ checked: 3, sent: 2, failed: 0 });
    expect(sentTo().sort()).toEqual(['olga.owner@example.com', 'vera.viewer@example.com']);
    expect(sentEmail().kind).toBe('weekly-digest');
    expect(sentEmail().html).toContain('Borscht');
    expect(sentEmail().html).toContain('https://cook.test/unsubscribe#');
    // The quiet one was checked too: next week starts from now.
    const [row] = await testDb().select().from(emailDigests).where(eq(emailDigests.userId, quiet));
    expect(row.lastCheckedAt).toEqual(NOW);
  });

  it('never sends twice in a week: a second run finds everyone claimed', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    await run();
    expect(await run(new Date(NOW.getTime() + HOUR))).toEqual({ checked: 0, sent: 0, failed: 0 });
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  it('only one of two runs at once sends (the claim is a compare-and-set)', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    await Promise.all([run(), run()]);
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  it('next week covers only what happened since the last run', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner, 'en', ago(7 * DAY));
    await addRecipe(cookbookId, editor, 'Last week', ago(7 * DAY + HOUR));
    await addRecipe(cookbookId, editor, 'This week', ago(DAY));
    await run();
    expect(sentEmail().text).toContain('This week');
    expect(sentEmail().text).not.toContain('Last week');
  });

  it('gives the claim back when the send fails, so the next run retries', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    sendEmail.mockRejectedValueOnce(new Error('smtp down'));
    expect(await run()).toEqual({ checked: 1, sent: 0, failed: 1 });
    expect(await run(new Date(NOW.getTime() + HOUR))).toMatchObject({ sent: 1 });
  });

  // regression: only the send was guarded, so a failed read stopped the whole
  // run and left that person claimed for a week without an email (review).
  it('gives the claim back on a failed read and goes on to the next person', async () => {
    const { owner, viewer, editor, cookbookId } = await seedFamily();
    await Promise.all([turnOn(owner), turnOn(viewer)]);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    let calls = 0;
    beforeCollect.hook = async () => {
      if (calls++ === 0) throw new Error('connection reset');
    };
    expect(await run()).toEqual({ checked: 2, sent: 1, failed: 1 });
    beforeCollect.hook = null;
    expect(await run(new Date(NOW.getTime() + HOUR))).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(sentTo().sort()).toEqual(['olga.owner@example.com', 'vera.viewer@example.com']);
  });

  it('sends nothing to someone another run claimed after this one', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    beforeCollect.hook = async () => {
      await testDb()
        .update(emailDigests)
        .set({ lastCheckedAt: new Date(NOW.getTime() + 1) });
    };
    await run();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('sends nothing to someone who turned it off after being picked', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    // Turned off between the claim and the send.
    beforeCollect.hook = () => setDigest(testDb(), owner, false, 'en');
    await run();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('writes in the language stored for the recipient', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner, 'ru');
    await addRecipe(cookbookId, editor, 'Борщ', ago(DAY));
    await run();
    expect(sentEmail().subject).toBe('Неделя в ваших кулинарных книгах');
    expect(sentEmail().html).toContain('lang="ru"');
  });
});

describe('GET /api/cron/weekly-digest', () => {
  const request = (authorization?: string) =>
    new Request('http://cook.test/api/cron/weekly-digest', {
      headers: authorization ? { authorization } : undefined,
    });

  it('is off without CRON_SECRET and refuses a wrong token', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await GET(request(`Bearer ${SECRET}`))).status).toBe(404);
    vi.stubEnv('CRON_SECRET', SECRET);
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request('Bearer wrong'))).status).toBe(401);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('runs with the right token, links to the production domain, and logs counts only', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'cook.example.org');
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner);
    await addRecipe(cookbookId, editor, 'Borscht', new Date(Date.now() - HOUR));
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});

    const res = await GET(request(`Bearer ${SECRET}`));
    expect(await res.json()).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(sentEmail().html).toContain('https://cook.example.org/unsubscribe#');
    expect(log).toHaveBeenCalledExactlyOnceWith('weekly_digest checked=1 sent=1 failed=0');
  });
});

describe('setDigestAction', () => {
  it('sends a signed-out caller to sign in', async () => {
    currentUser.mockResolvedValue(null);
    await expect(setDigestAction(true)).rejects.toThrow('REDIRECT /sign-in');
  });

  it('turns only the caller’s own email on and off, in their language', async () => {
    const { owner, viewer } = await seedFamily();
    currentUser.mockResolvedValue({ id: viewer, name: 'Vera Viewer', image: null });
    locale.value = 'ru';
    expect(await setDigestAction(true)).toEqual({ ok: true });
    expect(await isDigestOn(testDb(), viewer)).toBe(true);
    expect(await isDigestOn(testDb(), owner)).toBe(false);
    const [row] = await testDb().select().from(emailDigests);
    expect(row.locale).toBe('ru');
    expect(await setDigestAction(false)).toEqual({ ok: true });
    expect(await isDigestOn(testDb(), viewer)).toBe(false);
  });

  // regression: turning off deleted the row and lost last_checked_at, so off
  // then on again made them due at once and re-sent the same week (review).
  it('keeps the last check when turned off and on again, so it cannot send twice in a week', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    await turnOn(owner);
    await addRecipe(cookbookId, editor, 'Borscht', ago(DAY));
    await run();
    expect(sendEmail).toHaveBeenCalledOnce();

    currentUser.mockResolvedValue(null);
    await unsubscribeAction(unsubscribeToken(owner));
    currentUser.mockResolvedValue({ id: owner, name: 'Olga Owner', image: null });
    await setDigestAction(true);
    expect(await isDigestOn(testDb(), owner)).toBe(true);
    const [row] = await testDb().select().from(emailDigests);
    expect(row.lastCheckedAt).toEqual(NOW);

    await run(new Date(NOW.getTime() + DAY));
    expect(sendEmail).toHaveBeenCalledOnce();
  });
});

describe('setLocaleAction', () => {
  it('moves the weekly email to the new language for someone who gets it', async () => {
    const { owner } = await seedFamily();
    await turnOn(owner, 'en');
    currentUser.mockResolvedValue({ id: owner, name: 'Olga Owner', image: null });
    await setLocaleAction('ru');
    const [row] = await testDb().select().from(emailDigests);
    expect(row.locale).toBe('ru');
  });

  it('turns nothing on for someone who does not get it', async () => {
    const { owner } = await seedFamily();
    currentUser.mockResolvedValue({ id: owner, name: 'Olga Owner', image: null });
    await setLocaleAction('ru');
    expect(await isDigestOn(testDb(), owner)).toBe(false);
  });
});

describe('unsubscribeAction', () => {
  it('turns the email off for the person the link was made for, signed out', async () => {
    const { owner, viewer } = await seedFamily();
    await Promise.all([turnOn(owner), turnOn(viewer)]);
    currentUser.mockResolvedValue(null);
    expect(await unsubscribeAction(unsubscribeToken(viewer))).toEqual({ status: 'done' });
    expect(await isDigestOn(testDb(), viewer)).toBe(false);
    expect(await isDigestOn(testDb(), owner)).toBe(true);
  });

  it('answers the same for a valid link whose email was already off', async () => {
    const { viewer } = await seedFamily();
    expect(await unsubscribeAction(unsubscribeToken(viewer))).toEqual({ status: 'done' });
  });

  it('changes nothing for a forged, tampered or malformed token', async () => {
    const { owner, viewer } = await seedFamily();
    await turnOn(owner);
    const mine = unsubscribeToken(viewer);
    // Someone else's id with my signature.
    const forged = `${Buffer.from(owner).toString('base64url')}.${mine.split('.')[1]}`;
    // The MAC's second-to-last character carries full bits (the last only 4).
    const flipped = mine.slice(0, -2) + (mine.at(-2) === 'A' ? 'B' : 'A') + mine.at(-1);
    for (const token of [forged, flipped, 'nope', '', mine + '.x']) {
      expect(await unsubscribeAction(token)).toEqual({ status: 'invalid' });
    }
    expect(await isDigestOn(testDb(), owner)).toBe(true);
  });
});

describe('account deletion', () => {
  it('takes the weekly email setting with it', async () => {
    const { owner } = await seedFamily();
    await turnOn(owner);
    await testDb().delete(users).where(eq(users.id, owner));
    expect(await testDb().select().from(emailDigests)).toEqual([]);
  });
});
