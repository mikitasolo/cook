import { describe, expect, it, vi } from 'vitest';
import * as client from '@/db/client';
import { GET } from '@/app/api/health/route';
import { setupTestDb } from '../db';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());

setupTestDb();

describe('GET /api/health', () => {
  it('answers ok after a database round trip', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('answers 503 and nothing else when the database is unreachable', async () => {
    vi.spyOn(client, 'getDb').mockRejectedValueOnce(new Error('connect ECONNREFUSED 10.0.0.1'));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
  });
});
