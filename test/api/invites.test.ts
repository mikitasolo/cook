import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbookMembers, cookbooks, inviteLinks } from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

const invites = await import('@/lib/invites');
const sharing = await import('@/app/(app)/cookbooks/sharingActions');
const join = await import('@/app/(auth)/join/actions');

setupTestDb();

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function roleOf(cookbookId: string, userId: string) {
  const [row] = await testDb()
    .select()
    .from(cookbookMembers)
    .where(eq(cookbookMembers.userId, userId));
  return row?.cookbookId === cookbookId ? row.role : undefined;
}

beforeEach(() => {
  currentUser.mockReset();
});

describe('invite tokens', () => {
  it('are 32 url-safe characters, different every time, and stored only as a hash', async () => {
    const { owner, cookbookId } = await seedFamily();
    const { token } = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'viewer',
      createdBy: owner,
    });
    expect(invites.isInviteTokenFormat(token)).toBe(true);
    expect(invites.generateInviteToken()).not.toBe(token);
    const rows = await testDb().select().from(inviteLinks);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(rows[0].tokenHash).toBe(invites.hashInviteToken(token));
  });

  it.each([undefined, '', 'short', 'x'.repeat(33), 'a'.repeat(31) + '!', 42])(
    'treat %j as malformed',
    (value) => {
      expect(invites.isInviteTokenFormat(value)).toBe(false);
    }
  );
});

describe('resolveInvite', () => {
  it('finds a live link with its cookbook and the inviter’s display name', async () => {
    const { owner, cookbookId } = await seedFamily();
    const { token } = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'editor',
      createdBy: owner,
    });
    expect(await invites.resolveInvite(testDb(), token)).toMatchObject({
      cookbookId,
      cookbookName: 'Family',
      role: 'editor',
      inviterName: 'Olga Owner',
    });
  });

  it('answers the same null for unknown, expired, revoked and deleted-cookbook links', async () => {
    const { owner, cookbookId } = await seedFamily();
    const make = () =>
      invites.createInviteLink(testDb(), { cookbookId, role: 'viewer', createdBy: owner });

    expect(await invites.resolveInvite(testDb(), invites.generateInviteToken())).toBeNull();
    expect(await invites.resolveInvite(testDb(), 'not a token')).toBeNull();

    const expired = await make();
    const later = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    expect(await invites.resolveInvite(testDb(), expired.token, later)).toBeNull();

    const revoked = await make();
    expect(await invites.revokeInviteLink(testDb(), cookbookId, revoked.link.id)).toBe(true);
    expect(await invites.resolveInvite(testDb(), revoked.token)).toBeNull();
    expect(await invites.revokeInviteLink(testDb(), cookbookId, revoked.link.id)).toBe(false);

    const orphan = await make();
    await testDb().delete(cookbooks).where(eq(cookbooks.id, cookbookId));
    expect(await invites.resolveInvite(testDb(), orphan.token)).toBeNull();
  });
});

describe('joinWithInvite', () => {
  it('adds a newcomer with the link’s role, but never changes an existing role or the owner', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const newcomer = await seedUser('New Person');
    const { token } = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'editor',
      createdBy: owner,
    });
    const invite = (await invites.resolveInvite(testDb(), token))!;

    expect(await invites.joinWithInvite(testDb(), invite, newcomer)).toBe('joined');
    expect(await roleOf(cookbookId, newcomer)).toBe('editor');
    expect(await invites.joinWithInvite(testDb(), invite, viewer)).toBe('already-in');
    expect(await roleOf(cookbookId, viewer)).toBe('viewer');
    expect(await invites.joinWithInvite(testDb(), invite, owner)).toBe('already-in');
    expect(await roleOf(cookbookId, owner)).toBeUndefined();
  });
});

describe('sharing actions', () => {
  it('lets only the owner make links, up to the cap', async () => {
    const { owner, editor, stranger, cookbookId } = await seedFamily();
    signedInAs(editor);
    expect(await sharing.createInviteAction(cookbookId, 'viewer')).toEqual({
      ok: false,
      error: 'Only the owner can do that.',
    });
    signedInAs(stranger);
    expect(await sharing.createInviteAction(cookbookId, 'viewer')).toEqual(
      await sharing.createInviteAction('nope', 'viewer')
    );
    signedInAs(owner);
    expect((await sharing.createInviteAction(cookbookId, 'owner')).ok).toBe(false); // a link never makes an owner
    for (let i = 0; i < invites.LIVE_INVITE_CAP; i++) {
      expect((await sharing.createInviteAction(cookbookId, 'viewer')).ok).toBe(true);
    }
    expect(await sharing.createInviteAction(cookbookId, 'viewer')).toMatchObject({
      ok: false,
      error: /live links/,
    });
  });

  it('lets only the owner turn a link off', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const { link, token } = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'viewer',
      createdBy: owner,
    });
    signedInAs(editor);
    expect((await sharing.revokeInviteAction(cookbookId, link.id)).ok).toBe(false);
    signedInAs(owner);
    expect(await sharing.revokeInviteAction(cookbookId, link.id)).toEqual({ ok: true });
    expect(await invites.resolveInvite(testDb(), token)).toBeNull();
  });

  it('lets the owner change a member’s role, never their own, and nobody else', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    signedInAs(editor);
    expect((await sharing.changeRoleAction(cookbookId, viewer, 'editor')).ok).toBe(false);
    expect(await roleOf(cookbookId, viewer)).toBe('viewer');
    signedInAs(owner);
    expect(await sharing.changeRoleAction(cookbookId, viewer, 'editor')).toEqual({ ok: true });
    expect(await roleOf(cookbookId, viewer)).toBe('editor');
    expect((await sharing.changeRoleAction(cookbookId, owner, 'viewer')).ok).toBe(false);
    expect((await sharing.changeRoleAction(cookbookId, viewer, 'owner')).ok).toBe(false);
  });

  it('lets the owner remove a member, and nobody else', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    signedInAs(editor);
    expect((await sharing.removeMemberAction(cookbookId, viewer)).ok).toBe(false);
    signedInAs(owner);
    expect(await sharing.removeMemberAction(cookbookId, viewer)).toEqual({ ok: true });
    expect(await roleOf(cookbookId, viewer)).toBeUndefined();
    expect((await sharing.removeMemberAction(cookbookId, viewer)).ok).toBe(false);
  });

  it('lets a member leave, but not the owner, and answers a stranger like a missing cookbook', async () => {
    const { owner, viewer, stranger, cookbookId } = await seedFamily();
    signedInAs(viewer);
    await expect(sharing.leaveCookbookAction(cookbookId)).rejects.toThrow(/^REDIRECT \/$/);
    expect(await roleOf(cookbookId, viewer)).toBeUndefined();
    signedInAs(owner);
    expect((await sharing.leaveCookbookAction(cookbookId)).ok).toBe(false);
    signedInAs(stranger);
    expect(await sharing.leaveCookbookAction(cookbookId)).toEqual(
      await sharing.leaveCookbookAction('nope')
    );
  });
});

describe('joining through a link', () => {
  it('previews for each kind of visitor', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const newcomer = await seedUser('New Person');
    const { token } = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'viewer',
      createdBy: owner,
    });

    signedInAs(null);
    expect(await join.previewInviteAction(token)).toEqual({ status: 'signed-out' });
    signedInAs(newcomer);
    expect(await join.previewInviteAction('x'.repeat(32))).toEqual({ status: 'invalid' });
    expect(await join.previewInviteAction(token)).toEqual({
      status: 'ok',
      cookbookName: 'Family',
      inviterName: 'Olga Owner',
      role: 'viewer',
    });
    signedInAs(viewer);
    expect(await join.previewInviteAction(token)).toEqual({
      status: 'already-in',
      cookbookId,
      cookbookName: 'Family',
    });
  });

  it('joins and opens the cookbook; a dead link says so and adds nobody', async () => {
    const { owner, cookbookId } = await seedFamily();
    const newcomer = await seedUser('New Person');
    const { token, link } = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'viewer',
      createdBy: owner,
    });
    signedInAs(newcomer);
    await expect(join.acceptInviteAction(token)).rejects.toThrow(
      `REDIRECT /cookbooks/${cookbookId}`
    );
    expect(await roleOf(cookbookId, newcomer)).toBe('viewer');

    const late = await seedUser('Late Person');
    await invites.revokeInviteLink(testDb(), cookbookId, link.id);
    signedInAs(late);
    expect((await join.acceptInviteAction(token)).error).toMatch(/doesn’t work/);
    expect(await roleOf(cookbookId, late)).toBeUndefined();
  });

  it('limits opening and joining per person, before looking the link up', async () => {
    const { owner, cookbookId } = await seedFamily();
    const newcomer = await seedUser('New Person');
    const { token } = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'viewer',
      createdBy: owner,
    });
    const rateLimits = await import('@/lib/rateLimit');
    const limit = vi.fn(async () => ({ success: false, reset: Date.now() + 60_000 }));
    rateLimits.__setLimiters({ inviteJoin: { limit } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      signedInAs(newcomer);
      expect(await join.previewInviteAction(token)).toEqual({
        status: 'busy',
        message: 'You’ve opened a lot of invite links. Try again in 1 minute.',
      });
      expect((await join.acceptInviteAction(token)).error).toMatch(/a lot of invite links/);
      expect(limit).toHaveBeenCalledWith(rateLimits.storedKey(rateLimits.userKey(newcomer)));
      expect(await roleOf(cookbookId, newcomer)).toBeUndefined();
    } finally {
      rateLimits.__setLimiters(null);
    }
  });

  it('sends a signed-out visitor to sign in before joining', async () => {
    signedInAs(null);
    await expect(join.acceptInviteAction('x'.repeat(32))).rejects.toThrow(
      'REDIRECT /sign-in?next=%2Fjoin'
    );
  });
});

describe('listing people and links', () => {
  it('lists the owner first, then members by name, with no emails; and live links only', async () => {
    const { owner, cookbookId } = await seedFamily();
    const { listPeople } = await import('@/lib/members');
    const people = await listPeople(testDb(), cookbookId);
    expect(people.map((p) => [p.name, p.role])).toEqual([
      ['Olga Owner', 'owner'],
      ['Eddie Editor', 'editor'],
      ['Vera Viewer', 'viewer'],
    ]);
    expect(JSON.stringify(people)).not.toContain('@');

    const keep = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'viewer',
      createdBy: owner,
    });
    const drop = await invites.createInviteLink(testDb(), {
      cookbookId,
      role: 'editor',
      createdBy: owner,
    });
    await invites.revokeInviteLink(testDb(), cookbookId, drop.link.id);
    expect((await invites.listLiveInvites(testDb(), cookbookId)).map((l) => l.id)).toEqual([
      keep.link.id,
    ]);
  });
});
