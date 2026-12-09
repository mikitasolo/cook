import { describe, expect, it } from 'vitest';
import { signInEmail } from '@/lib/email/signInEmail';

describe('signInEmail', () => {
  it('links to the magic link in both parts, with a fixed subject', () => {
    const url = 'https://cook.example/api/auth/callback/nodemailer?token=abc&email=a%40b.c';
    const email = signInEmail(url, 'cook.example');
    expect(email.subject).toBe('Your sign-in link for Cook');
    expect(email.text).toContain(url);
    expect(email.html).toContain(
      'href="https://cook.example/api/auth/callback/nodemailer?token=abc&amp;email=a%40b.c"'
    );
  });

  it('escapes the link and host in the HTML', () => {
    const email = signInEmail('https://x.example/"><script>alert(1)</script>', '<b>x</b>');
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<b>x</b>');
  });
});
