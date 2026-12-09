import 'server-only';

/**
 * Configuration read from the environment, in one place, each value checked
 * where it's read so a misconfigured deployment fails loudly and early.
 */

/** True on any Vercel deployment (Preview or Production), false locally, in tests and E2E. */
export function isDeployed(): boolean {
  return Boolean(process.env.VERCEL_ENV) && process.env.VERCEL_ENV !== 'development';
}

/**
 * How email leaves the app (`EMAIL_TRANSPORT`):
 * - `smtp`: sent through the `SMTP_*` server.
 * - `console`: printed to the server log, never sent. Local only: a printed
 *   magic link is a working credential, so a deployment refuses it.
 * Defaults to `console` locally and `smtp` when deployed.
 */
export type EmailTransport = 'smtp' | 'console';

export function emailTransport(): EmailTransport {
  const value = process.env.EMAIL_TRANSPORT?.trim() || (isDeployed() ? 'smtp' : 'console');
  if (value !== 'smtp' && value !== 'console') {
    throw new Error('EMAIL_TRANSPORT must be "smtp" or "console"');
  }
  if (value === 'console' && isDeployed()) {
    throw new Error('EMAIL_TRANSPORT=console is only allowed locally');
  }
  return value;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
}

export function smtpConfig(): SmtpConfig {
  const host = required('SMTP_HOST');
  const port = Number(process.env.SMTP_PORT?.trim() || 587);
  if (!Number.isInteger(port) || port <= 0) throw new Error('SMTP_PORT must be a port number');
  return {
    host,
    port,
    secure: (process.env.SMTP_SECURE?.trim() || String(port === 465)) === 'true',
    user: required('SMTP_USER'),
    password: required('SMTP_PASSWORD'),
  };
}

/** The From address of every email. */
export function emailFrom(): string {
  return (
    process.env.EMAIL_FROM?.trim() ||
    (isDeployed() ? required('EMAIL_FROM') : 'Cook <cook@localhost>')
  );
}

/**
 * Auth.js's signing secret. Required when deployed; locally a fixed
 * development value stands in, so a fresh checkout signs in with no setup.
 */
export function authSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret) return secret;
  if (isDeployed()) throw new Error('AUTH_SECRET is not set');
  return 'cook-local-development-secret-not-for-deployments';
}

/**
 * Local and E2E only: a folder where the console transport also writes each
 * email as JSON, so an E2E spec can follow a magic link. Ignored when deployed.
 */
export function emailOutboxDir(): string | null {
  return isDeployed() ? null : process.env.EMAIL_OUTBOX_DIR?.trim() || null;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export interface TurnstileKeys {
  siteKey: string;
  secretKey: string;
}

/**
 * Cloudflare Turnstile on the sign-in form (`lib/turnstile.ts`), or `null`
 * while it's off (local dev, tests, E2E). All or nothing: a secret without a
 * site key would refuse every sign-in (no widget, so no token), and a site key
 * without a secret would show a widget nothing checks, so exactly one set
 * throws. Only the names are reported, never a value.
 */
export function turnstileKeys(): TurnstileKeys | null {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (siteKey && secretKey) return { siteKey, secretKey };
  if (siteKey || secretKey) {
    throw new Error('Set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY, or neither');
  }
  return null;
}
