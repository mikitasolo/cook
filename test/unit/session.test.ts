import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', () => ({ auth }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

const { getCurrentUser, requireUser } = await import('@/lib/session');

beforeEach(() => {
  auth.mockReset();
});

describe('requireUser', () => {
  it('sends a signed-out visitor to sign in, coming back afterwards', async () => {
    auth.mockResolvedValue(null);
    await expect(requireUser('/cookbooks/1?tab=log')).rejects.toThrow(
      'REDIRECT /sign-in?next=%2Fcookbooks%2F1%3Ftab%3Dlog'
    );
  });

  it('sends someone without a display name to welcome first', async () => {
    auth.mockResolvedValue({ user: { id: 'u1', name: null, image: null } });
    await expect(requireUser('/')).rejects.toThrow('REDIRECT /welcome?next=%2F');
  });

  it('answers the person when signed in with a name', async () => {
    auth.mockResolvedValue({ user: { id: 'u1', name: 'Ann', image: null } });
    expect(await requireUser('/')).toEqual({ id: 'u1', name: 'Ann', image: null });
  });
});

describe('getCurrentUser', () => {
  it('treats a session without a user id as signed out', async () => {
    auth.mockResolvedValue({ user: { id: '', name: 'Ann', image: null } });
    expect(await getCurrentUser()).toBeNull();
  });
});
