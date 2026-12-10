# Auth & email

## Sign-in

- **Auth.js v5** (`lib/auth.ts`), magic links only, **database sessions** (Drizzle adapter on `users`, `accounts`, `sessions`, `verification_tokens`), 90-day sessions refreshed daily, links valid 24 hours and single use. Initialised lazily per request since `getDb()` is async.
- **The sign-in form** posts to the `requestSignInLink` server action, which normalises the address (trim, lowercase), validates it, and calls `signIn('nodemailer', { redirect: false })`; the form then shows "Check your email" itself. A failed send says so and logs no address.
- **New accounts** are created by the adapter on the first verified sign-in and land on `/welcome` (`pages.newUser`) to set a display name; `requireUser` also sends anyone without one there.
- **Redirect targets** (`next`, Auth.js's `callbackUrl`) go through `safeNextPath` (`lib/safeRedirect.ts`): a path on this site or `/`.
- **`AUTH_SECRET`** is required when deployed; locally a fixed development secret stands in (`lib/env.ts`).
- **The only way a link is sent** is that action: Auth.js's own `POST /api/auth/signin/nodemailer` answers 404 (`app/api/auth/[...nextauth]/route.ts`; the action calls Auth.js directly, not through the route). In order, so a refused request sends nothing: the address, then the **Turnstile** token (`lib/turnstile.ts`), then the **rate limits** per IP and per address (`signInIp`, `signInEmail`, fail-closed; see backend.md).
- **Turnstile** (`TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`, both or neither; off locally and in E2E): the widget (`components/TurnstileWidget.tsx`, invisible unless Cloudflare wants a click) hands the form a token at submit; the action checks it with `siteverify`, and that it was solved for the `sign-in` action. A token Cloudflare refuses, a missing one included, is refused (the form then says to finish the check, or, when Cloudflare's script was blocked, to allow `challenges.cloudflare.com`, and loads it again); when Cloudflare gives no verdict (down, slow, our secret wrong) sign-in goes ahead and the limits are the backstop. A failed try resets the widget (tokens are single-use). Logs carry outcomes and error codes, never the token or IP.

## Pages and actions

- A page that needs a person calls `requireUser(path)` first; a page that only reads whether someone is signed in calls `getCurrentUser()`.
- A server action is a public endpoint: it calls `getCurrentUser()` and checks access itself, never trusting that the page it came from did.

## Your account: export and deletion (COOK-22)

- **`/account`** (account menu → Your account): download your data, delete your account. Everything in `lib/account.ts`; both act only on the caller, with no id to name anyone else.
- **Export** (`GET /account/export`, `dataExport` limit, fail-open): a JSON download of your profile (your own email: it's yours), the cookbooks you own with every recipe and cook log entry (other cooks by display name, never email), the recipes you added to cookbooks you can still open, your log entries in other people's cookbooks (named only while you can still open the cookbook: leaving one stops it being yours to read), and your own favorites / want-to-cook marks and the meals you planned (private or shared; `mealPlan`), both only on recipes in cookbooks you can still open, and your shopping list. Photos as URLs. `Cache-Control: private, no-store`.
- **Deletion** (`deleteAccountAction`, typing “delete my account”, `confirmsAccountDeletion`): one transaction (`lib/account.ts`, run again if it loses a deadlock) that locks and collects the files of every cookbook they own (as deleting one cookbook does), then locks the user row (any later insert naming them waits and fails its foreign key; an upload whose row fails that way frees its stored file), collects any cookbook made in between, deletes those cookbooks for everyone in them, deletes their unattached uploads, their pending sign-in links, then the user row. Sessions, OAuth links, memberships, marks, meal plan entries and the shopping list cascade; recipes, log entries and attached photos in other people's cookbooks stay with the author nulled (`ON DELETE SET NULL`), shown as “Someone”, as when a member leaves. Files are freed after commit (a store failure is logged with a count, never URLs, and doesn't stop the rest); then this browser is signed out to `/sign-in?deleted=1`. Ownership is never transferred.

## Email

- **One way out**: `sendEmail(to, rendered)` (`lib/email/send.ts`). `EMAIL_TRANSPORT` is `console` locally by default (prints recipient, subject, link; sends nothing; a deployment refuses it, since a printed magic link is a working credential) and `smtp` when deployed.
- **On the smtp path nothing personal is logged**: not the recipient, not the link, not even in a send error (`describeSendError` keeps only codes).
- **Templates** (`lib/email/*Email.ts`) are pure functions returning subject, HTML and text; subjects carry no free text; every user value in the HTML goes through `escapeHtml`.
- **E2E outbox**: with `EMAIL_OUTBOX_DIR` set (never honoured on a deployment), the console transport also writes each email as JSON so a spec can follow the link.
