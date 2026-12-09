import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const handlers = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
vi.mock('@/lib/auth', () => ({ handlers }));

const route = await import('@/app/api/auth/[...nextauth]/route');

beforeEach(() => {
  handlers.POST.mockReset().mockResolvedValue(new Response('ok'));
});

const post = (path: string) => new NextRequest(`http://cook.test${path}`, { method: 'POST' });

describe('/api/auth', () => {
  it('refuses Auth.js’s own magic-link request: only the sign-in action, with its checks, sends one', async () => {
    for (const path of ['/api/auth/signin/nodemailer', '/api/auth/signin/nodemailer/']) {
      expect((await route.POST(post(path))).status).toBe(404);
    }
    expect(handlers.POST).not.toHaveBeenCalled();
  });

  it('passes every other POST to Auth.js', async () => {
    const res = await route.POST(post('/api/auth/signout'));
    expect(await res.text()).toBe('ok');
    expect(handlers.POST).toHaveBeenCalledTimes(1);
    expect(route.GET).toBe(handlers.GET);
  });
});
