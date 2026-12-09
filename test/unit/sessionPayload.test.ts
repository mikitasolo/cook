import { describe, expect, it } from 'vitest';
import { sessionPayload } from '@/lib/sessionPayload';

describe('sessionPayload', () => {
  it('gives out id, name and image only, never the email or anything else on the row', () => {
    const row = {
      id: 'u1',
      name: 'Ann',
      image: null,
      email: 'ann@example.com',
      emailVerified: new Date(),
      sessionToken: 'secret',
    };
    const payload = sessionPayload(row, new Date('2027-01-01T00:00:00Z'));
    expect(payload).toEqual({
      user: { id: 'u1', name: 'Ann', image: null },
      expires: '2027-01-01T00:00:00.000Z',
    });
    expect(JSON.stringify(payload)).not.toContain('ann@example.com');
  });
});
