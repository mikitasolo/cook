import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signInEmail } from '@/lib/email/signInEmail';

const sendMail = vi.hoisted(() => vi.fn());
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }));

const { describeSendError, sendEmail } = await import('@/lib/email/send');

const LINK = 'https://cook.example/api/auth/callback/nodemailer?token=secret-token';
const email = signInEmail(LINK, 'cook.example');

beforeEach(() => {
  sendMail.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('sendEmail, console transport', () => {
  it('prints and sends nothing, and fills the outbox when asked', async () => {
    const outbox = await mkdtemp(path.join(tmpdir(), 'cook-outbox-'));
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('EMAIL_TRANSPORT', 'console');
    vi.stubEnv('EMAIL_OUTBOX_DIR', outbox);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    await sendEmail('ann@example.com', email);

    expect(sendMail).not.toHaveBeenCalled();
    expect(log.mock.calls[0][0]).toContain(LINK);
    const saved = JSON.parse(await readFile(path.join(outbox, 'ann%40example.com.json'), 'utf8'));
    expect(saved).toEqual({ to: 'ann@example.com', subject: email.subject, link: LINK });
  });
});

describe('sendEmail, smtp transport', () => {
  beforeEach(() => {
    vi.stubEnv('EMAIL_TRANSPORT', 'smtp');
    vi.stubEnv('SMTP_HOST', 'smtp.example');
    vi.stubEnv('SMTP_USER', 'user');
    vi.stubEnv('SMTP_PASSWORD', 'pass');
    vi.stubEnv('EMAIL_FROM', 'Cook <cook@example.com>');
  });

  it('sends the HTML and text parts from the configured sender', async () => {
    sendMail.mockResolvedValue({});
    await sendEmail('ann@example.com', email);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Cook <cook@example.com>',
        to: 'ann@example.com',
        subject: email.subject,
        html: email.html,
        text: email.text,
      })
    );
  });

  it('fails without logging the recipient or the link', async () => {
    const failure = Object.assign(new Error('550 ann@example.com unknown, link ' + LINK), {
      code: 'EENVELOPE',
      responseCode: 550,
    });
    sendMail.mockRejectedValue(failure);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    const error = await sendEmail('ann@example.com', email).catch((e: Error) => e);

    const everything = JSON.stringify(logged.mock.calls) + String(error);
    expect(everything).toContain('code=EENVELOPE');
    expect(everything).not.toContain('ann@example.com');
    expect(everything).not.toContain('secret-token');
  });
});

describe('describeSendError', () => {
  it('copes with things that are not errors', () => {
    expect(describeSendError('nope')).toBe('unknown error');
  });
});
