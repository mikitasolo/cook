import 'server-only';
import { DrizzleAdapter } from '@auth/drizzle-adapter';
import NextAuth from 'next-auth';
import Nodemailer from 'next-auth/providers/nodemailer';
import { getDb } from '@/db/client';
import { accounts, sessions, users, verificationTokens } from '@/db/schema';
import { createDefaultCookbook } from '@/lib/cookbooks';
import { authSecret } from '@/lib/env';
import { sendEmail } from '@/lib/email/send';
import { signInEmail } from '@/lib/email/signInEmail';
import { sessionPayload } from '@/lib/sessionPayload';

/**
 * Auth.js v5: magic-link sign-in, database sessions in Postgres. Initialised
 * lazily per request because the database client is async (db/client.ts).
 *
 * Exports the route `handlers`, `auth()` for server code, and the `signIn` /
 * `signOut` server actions.
 */
export const { handlers, auth, signIn, signOut } = NextAuth(async () => ({
  adapter: DrizzleAdapter(await getDb(), {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  secret: authSecret(),
  // Behind Vercel's proxy and on localhost: derive URLs from the Host header.
  trustHost: true,
  session: { strategy: 'database', maxAge: 60 * 60 * 24 * 90, updateAge: 60 * 60 * 24 },
  providers: [
    Nodemailer({
      // Never dialled: sendVerificationRequest below sends through lib/email,
      // which honours EMAIL_TRANSPORT. Auth.js only checks one is configured.
      server: { jsonTransport: true },
      maxAge: 60 * 60 * 24,
      async sendVerificationRequest({ identifier, url }) {
        await sendEmail(identifier, signInEmail(url, new URL(url).host));
      },
    }),
  ],
  callbacks: {
    // What auth() and /api/auth/session give out: an explicit allowlist built
    // fresh from the user row, never the session row (it holds the token) and
    // never the email.
    session({ session, user }) {
      return sessionPayload(user, session.expires);
    },
  },
  events: {
    // A new account starts with one cookbook. If this fails the account still
    // works: home offers to create one.
    async createUser({ user }) {
      if (user.id) await createDefaultCookbook(await getDb(), user.id);
    },
  },
  pages: {
    signIn: '/sign-in',
    verifyRequest: '/sign-in',
    error: '/sign-in',
    newUser: '/welcome',
  },
}));
