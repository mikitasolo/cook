# Auth & email

## Sign-in

- **Auth.js v5** (`lib/auth.ts`), magic links only, **database sessions** (Drizzle adapter on `users`, `accounts`, `sessions`, `verification_tokens`), 90-day sessions refreshed daily, links valid 24 hours and single use. Initialised lazily per request since `getDb()` is async.
- **The sign-in form** posts to the `requestSignInLink` server action, which normalises the address (trim, lowercase), validates it, and calls `signIn('nodemailer', { redirect: false })`; the form then shows "Check your email" itself. A failed send says so and logs no address.
- **New accounts** are created by the adapter on the first verified sign-in and land on `/welcome` (`pages.newUser`) to set a display name; `requireUser` also sends anyone without one there.
- **Redirect targets** (`next`, Auth.js's `callbackUrl`) go through `safeNextPath` (`lib/safeRedirect.ts`): a path on this site or `/`.
- **`AUTH_SECRET`** is required when deployed; locally a fixed development secret stands in (`lib/env.ts`).
- **Not yet**: rate limiting and a bot check on the sign-in form (COOK-21).

## Pages and actions

- A page that needs a person calls `requireUser(path)` first; a page that only reads whether someone is signed in calls `getCurrentUser()`.
- A server action is a public endpoint: it calls `getCurrentUser()` and checks access itself, never trusting that the page it came from did.

## Email

- **One way out**: `sendEmail(to, rendered)` (`lib/email/send.ts`). `EMAIL_TRANSPORT` is `console` locally by default (prints recipient, subject, link; sends nothing; a deployment refuses it, since a printed magic link is a working credential) and `smtp` when deployed.
- **On the smtp path nothing personal is logged**: not the recipient, not the link, not even in a send error (`describeSendError` keeps only codes).
- **Templates** (`lib/email/*Email.ts`) are pure functions returning subject, HTML and text; subjects carry no free text; every user value in the HTML goes through `escapeHtml`.
- **E2E outbox**: with `EMAIL_OUTBOX_DIR` set (never honoured on a deployment), the console transport also writes each email as JSON so a spec can follow the link.
