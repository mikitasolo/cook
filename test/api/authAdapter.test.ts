import { DrizzleAdapter } from '@auth/drizzle-adapter';
import { describe, expect, it } from 'vitest';
import { accounts, sessions, users, verificationTokens } from '@/db/schema';
import { setupTestDb, testDb } from '../db';

setupTestDb();

// The Auth.js adapter against the real schema: the tables have the shape it
// needs, and a deleted account takes its sessions with it.
describe('Auth.js adapter on our schema', () => {
  const adapter = () =>
    DrizzleAdapter(testDb(), {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    });

  it('creates a user on first sign-in and finds them by email', async () => {
    const created = await adapter().createUser!({
      id: 'ignored',
      email: 'ann@example.com',
      emailVerified: new Date(),
    });
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await adapter().getUserByEmail!('ann@example.com'))?.id).toBe(created.id);
  });

  it('uses a verification token once', async () => {
    const token = {
      identifier: 'ann@example.com',
      token: 'hashed',
      expires: new Date(Date.now() + 60_000),
    };
    await adapter().createVerificationToken!(token);
    expect(
      await adapter().useVerificationToken!({ identifier: token.identifier, token: 'hashed' })
    ).toMatchObject({ token: 'hashed' });
    expect(
      await adapter().useVerificationToken!({ identifier: token.identifier, token: 'hashed' })
    ).toBeNull();
  });

  it('ends sessions when the account is deleted', async () => {
    const user = await adapter().createUser!({
      id: 'x',
      email: 'bob@example.com',
      emailVerified: null,
    });
    await adapter().createSession!({
      sessionToken: 's1',
      userId: user.id,
      expires: new Date(Date.now() + 60_000),
    });
    await adapter().deleteUser!(user.id);
    expect(await adapter().getSessionAndUser!('s1')).toBeNull();
  });
});
