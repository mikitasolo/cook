import { beforeEach, describe, expect, it, vi } from 'vitest';

const signIn = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', () => ({ signIn }));

const { requestSignInLink } = await import('@/app/(auth)/sign-in/actions');

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe('requestSignInLink', () => {
  beforeEach(() => {
    signIn.mockReset();
  });

  it('refuses something that is not an email, without sending', async () => {
    const state = await requestSignInLink({ status: 'idle' }, form({ email: 'grandma' }));
    expect(state.status).toBe('invalid');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('sends a link to the normalised address and keeps a safe next path', async () => {
    signIn.mockResolvedValue('/sign-in');
    const state = await requestSignInLink(
      { status: 'idle' },
      form({ email: '  Ann@Example.COM ', next: 'https://evil.example' })
    );
    expect(state).toEqual({ status: 'sent', email: 'ann@example.com' });
    expect(signIn).toHaveBeenCalledWith('nodemailer', {
      email: 'ann@example.com',
      redirectTo: '/',
      redirect: false,
    });
  });

  it('says so when the email could not be sent, and logs no address', async () => {
    signIn.mockRejectedValue(new Error('SMTP down for ann@example.com'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = await requestSignInLink({ status: 'idle' }, form({ email: 'ann@example.com' }));
    expect(state.status).toBe('failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('ann@example.com');
  });
});
