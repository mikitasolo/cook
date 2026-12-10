import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setLimiters, type Limiter } from '@/lib/rateLimit';

const getClient = vi.fn();
const forward = vi.fn();
vi.mock('@sentry/nextjs', () => ({ getClient: () => getClient() }));
vi.mock('@sentry/nextjs/tunnel', () => ({ POST: (request: Request) => forward(request) }));

const { POST } = await import('@/app/sentry-tunnel/route');

function envelope(headers: Record<string, string> = {}): Request {
  return new Request('https://cook.example/sentry-tunnel', {
    method: 'POST',
    body: '{"dsn":"https://public@o1.ingest.sentry.io/1"}\n{"type":"event"}\n{}',
    headers: { 'x-forwarded-for': '203.0.113.7', ...headers },
  });
}

function limiter(success: boolean): Limiter & { limit: ReturnType<typeof vi.fn> } {
  return { limit: vi.fn(async () => ({ success, reset: Date.now() + 60_000 })) };
}

beforeEach(() => {
  getClient.mockReset().mockReturnValue({});
  forward.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  __setLimiters(null);
  vi.restoreAllMocks();
});

describe('POST /sentry-tunnel', () => {
  it('answers 404 and forwards nothing while server-side Sentry is off', async () => {
    getClient.mockReturnValue(undefined);
    const errorReport = limiter(true);
    __setLimiters({ errorReport });

    const response = await POST(envelope());
    expect(response.status).toBe(404);
    expect(forward).not.toHaveBeenCalled();
    expect(errorReport.limit).not.toHaveBeenCalled();
  });

  it('forwards an envelope when on and under the limit', async () => {
    const errorReport = limiter(true);
    __setLimiters({ errorReport });
    const request = envelope();

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(forward).toHaveBeenCalledWith(request);
    expect(errorReport.limit).toHaveBeenCalledTimes(1);
    // Keyed on a hash of the IP, never the IP itself.
    expect(errorReport.limit.mock.calls[0]?.[0]).not.toContain('203.0.113.7');
  });

  it('refuses with 429 and forwards nothing over the limit', async () => {
    __setLimiters({ errorReport: limiter(false) });

    const response = await POST(envelope());
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBeTruthy();
    expect(forward).not.toHaveBeenCalled();
  });

  it('refuses an oversized envelope before forwarding it', async () => {
    __setLimiters({ errorReport: limiter(true) });

    const response = await POST(envelope({ 'content-length': String(2 * 1024 * 1024) }));
    expect(response.status).toBe(413);
    expect(forward).not.toHaveBeenCalled();
  });
});
