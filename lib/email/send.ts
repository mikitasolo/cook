import 'server-only';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { emailFrom, emailOutboxDir, emailTransport, smtpConfig } from '@/lib/env';
import type { RenderedEmail } from './signInEmail';

/**
 * The one place an email leaves the app, so nothing can bypass
 * `EMAIL_TRANSPORT`.
 *
 * - `console`: print recipient, subject and link to the server log; send nothing.
 * - `smtp`: send it, and never log the recipient or the link (a magic link in a
 *   log is a working credential), not even when the send fails.
 */
export async function sendEmail(to: string, email: RenderedEmail): Promise<void> {
  if (emailTransport() === 'console') {
    console.log(
      `[email] ${email.kind} email printed, not sent (EMAIL_TRANSPORT=console)\n` +
        `  To:      ${to}\n  Subject: ${email.subject}\n  Link:    ${email.link}`
    );
    const outbox = emailOutboxDir();
    if (outbox) {
      await mkdir(outbox, { recursive: true });
      await writeFile(
        path.join(outbox, `${encodeURIComponent(to)}.json`),
        JSON.stringify({ to, subject: email.subject, link: email.link })
      );
    }
    return;
  }

  const smtp = smtpConfig();
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.password },
    // Sent inside the request that caused it: fail in seconds, not minutes.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await transporter.sendMail({
      from: emailFrom(),
      to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  } catch (error) {
    const reason = describeSendError(error);
    console.error(`Could not send ${email.kind} email: ${reason}`);
    throw new Error(`Could not send ${email.kind} email (${reason})`);
  }
}

/** Nodemailer errors can carry the recipient; keep only the diagnostic codes. */
export function describeSendError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const { code, responseCode, command } = error as Error & Record<string, unknown>;
  return (
    [
      error.name,
      typeof code === 'string' && `code=${code}`,
      typeof responseCode === 'number' && `responseCode=${responseCode}`,
      typeof command === 'string' && `command=${command}`,
    ]
      .filter(Boolean)
      .join(' ') || 'unknown error'
  );
}
