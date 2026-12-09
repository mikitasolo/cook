import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { users } from '@/db/schema';
import { setupTestDb, testDb } from '../db';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

const { saveDisplayName } = await import('@/app/(auth)/welcome/actions');

setupTestDb();

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe('saveDisplayName', () => {
  beforeEach(async () => {
    currentUser.mockReset();
    await testDb().insert(users).values({ id: 'u1', email: 'ann@example.com' });
  });

  it('sends a signed-out visitor to sign in and writes nothing', async () => {
    currentUser.mockResolvedValue(null);
    await expect(saveDisplayName({ error: null }, form({ name: 'Ann' }))).rejects.toThrow(
      'REDIRECT /sign-in'
    );
    const [row] = await testDb().select().from(users).where(eq(users.id, 'u1'));
    expect(row.name).toBeNull();
  });

  it('refuses a blank name', async () => {
    currentUser.mockResolvedValue({ id: 'u1', name: null, image: null });
    expect(await saveDisplayName({ error: null }, form({ name: '   ' }))).toEqual({
      error: 'Enter a name',
    });
  });

  it("saves the caller's own name, normalised, and carries on to next", async () => {
    currentUser.mockResolvedValue({ id: 'u1', name: null, image: null });
    await expect(
      saveDisplayName({ error: null }, form({ name: '  Ann   K ', next: '/cookbooks/1' }))
    ).rejects.toThrow('REDIRECT /cookbooks/1');
    const [row] = await testDb().select().from(users).where(eq(users.id, 'u1'));
    expect(row.name).toBe('Ann K');
  });

  it('never redirects off-site', async () => {
    currentUser.mockResolvedValue({ id: 'u1', name: null, image: null });
    await expect(
      saveDisplayName({ error: null }, form({ name: 'Ann', next: '//evil.example' }))
    ).rejects.toThrow(/^REDIRECT \/$/);
  });
});
