import { describe, expect, it } from 'vitest';
import { authorizeCookbook, can, getCookbookAccess, type CookbookAction } from '@/lib/access';
import { setupTestDb, testDb } from '../db';
import { seedFamily } from './seed';

setupTestDb();

describe('getCookbookAccess', () => {
  it('answers each person their role, and nothing for a stranger or a missing cookbook', async () => {
    const { owner, editor, viewer, stranger, cookbookId } = await seedFamily();
    expect((await getCookbookAccess(testDb(), owner, cookbookId))?.role).toBe('owner');
    expect((await getCookbookAccess(testDb(), editor, cookbookId))?.role).toBe('editor');
    expect((await getCookbookAccess(testDb(), viewer, cookbookId))?.role).toBe('viewer');
    expect(await getCookbookAccess(testDb(), stranger, cookbookId)).toBeNull();
    expect(await getCookbookAccess(testDb(), owner, 'no-such-cookbook')).toBeNull();
  });
});

describe('can', () => {
  const matrix: [CookbookAction, boolean, boolean, boolean][] = [
    // action,        owner, editor, viewer
    ['read', true, true, true],
    ['log', true, true, true],
    ['editRecipes', true, true, false],
    ['manage', true, false, false],
  ];
  it.each(matrix)('%s: owner %s, editor %s, viewer %s', (action, owner, editor, viewer) => {
    expect(can('owner', action)).toBe(owner);
    expect(can('editor', action)).toBe(editor);
    expect(can('viewer', action)).toBe(viewer);
  });
});

describe('authorizeCookbook', () => {
  it('tells "can’t open" (not-found) apart from "can open, can’t do this" (forbidden)', async () => {
    const { owner, viewer, stranger, cookbookId } = await seedFamily();
    expect((await authorizeCookbook(testDb(), owner, cookbookId, 'manage')).ok).toBe(true);
    expect(await authorizeCookbook(testDb(), viewer, cookbookId, 'manage')).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(await authorizeCookbook(testDb(), stranger, cookbookId, 'read')).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });
});
