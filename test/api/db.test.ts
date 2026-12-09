import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { users } from '@/db/schema';
import { testDb, setupTestDb } from '../db';

setupTestDb();

describe('test database', () => {
  it('applies the migrations, so the schema is usable', async () => {
    const [created] = await testDb()
      .insert(users)
      .values({ email: 'ann@example.com', name: 'Ann' })
      .returning();
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.createdAt).toBeInstanceOf(Date);
  });

  it('starts every test empty', async () => {
    expect(await testDb().select().from(users)).toEqual([]);
  });

  it('keeps one account per email', async () => {
    await testDb().insert(users).values({ email: 'ann@example.com' });
    await expect(testDb().insert(users).values({ email: 'ann@example.com' })).rejects.toThrow();
    const rows = await testDb().select().from(users).where(eq(users.email, 'ann@example.com'));
    expect(rows).toHaveLength(1);
  });
});
