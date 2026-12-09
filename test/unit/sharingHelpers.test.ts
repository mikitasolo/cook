// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { clearPendingInvite, savePendingInvite, takePendingInvite } from '@/lib/pendingInvite';
import { inDays } from '@/lib/relativeDays';

afterEach(() => localStorage.clear());

describe('pending invite', () => {
  it('keeps a token for an hour in this browser, then forgets it', () => {
    savePendingInvite('tok', 1_000);
    expect(takePendingInvite(1_000 + 30 * 60 * 1000)).toBe('tok');
    expect(takePendingInvite(1_000 + 61 * 60 * 1000)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('clears, and survives garbage', () => {
    savePendingInvite('tok');
    clearPendingInvite();
    expect(takePendingInvite()).toBeNull();
    localStorage.setItem('cook-pending-invite', '{not json');
    expect(takePendingInvite()).toBeNull();
  });
});

describe('inDays', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  it.each([
    ['2026-12-09T11:00:00Z', 'today'],
    ['2026-12-10T10:00:00Z', 'tomorrow'],
    ['2026-12-23T12:00:00Z', 'in 14 days'],
  ])('%s → %s', (when, text) => {
    expect(inDays(new Date(when), now)).toBe(text);
  });
});
