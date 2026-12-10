# Domain invariants

Correctness and privacy rules that cut across every area. Never regress them; a change that needs to bend one asks the operator first.

## Access

- **One decision point.** Whether someone may open, edit or manage a cookbook, and anything inside it (recipes, photos, cook log), is decided by `lib/access.ts`: `getCookbookAccess` answers `owner`, `editor`, `viewer` or `null`; `can(role, action)` maps the four actions (`read`, `log`, `editRecipes`, `manage`); `authorizeCookbook` does both. A query that must return only what the caller can open (search, activity) puts `canReadCookbookSql` in its own `WHERE`, the same `read` decision in SQL. Pages, routes and server actions call it; they never read `cookbook_members` themselves. `test/api/access.test.ts` pins the role × action matrix.
- **Roles.** A cookbook has exactly one owner, by construction: `cookbooks.owner_id`, never a member row. Members (`cookbook_members`, role `editor` or `viewer`, a CHECK constraint) are viewers (read, log cooks, rate) or editors (also add, edit and delete recipes). Only the owner manages members, invites, the name and deletion.
- **Not found means not found.** A cookbook, recipe or log entry the caller can't open answers exactly like one that doesn't exist: pages call `notFound()` (the cookbook `not-found.tsx` says "may have been deleted, or isn't shared with you"), actions answer one "isn't available any more" message for both. Only someone who can open it may learn they lack a permission ("Only the owner can do that.").
- **Server actions authorize themselves**: each one reads the session and calls `authorizeCookbook` for its own action, whatever page it was called from. Every action gets an API test per role (owner, editor, viewer, stranger, missing).
- **Deleting a cookbook** deletes everything in it through `ON DELETE CASCADE` from every child table; a new table under a cookbook must cascade too. Typing the name confirms it (`confirmsName`).

## Sharing

- **Invite links** (`invite_links`, `lib/invites.ts`): made only by the owner, for `viewer` or `editor` (never owner), at most `LIVE_INVITE_CAP` (10) live per cookbook, valid `INVITE_TTL_DAYS` (14), usable by anyone holding one until then or until revoked.
- **Tokens**: 24 random bytes as 32 base64url characters, **stored only as SHA-256**; shown once, to the owner who made it. The link is `/join#<token>`: the token lives in the **URL fragment**, which browsers never send, so it never reaches request logs or a `Referer`; `/join` reads it client-side (`JoinInvite`, rendered only in the browser), removes it from the address bar at once, and passes it to the join actions in their POST body. A visitor who must sign in first keeps it in this browser for an hour (`lib/pendingInvite.ts`). Never log a token, never put one in a path or query.
- **Every dead link is the same**: `isInviteTokenFormat` is checked before any query, and `resolveInvite` answers one `null` for malformed, unknown, expired, revoked and deleted-cookbook links; `/join` shows one "This invite link doesn't work".
- **Joining** (`joinWithInvite`) adds a member with the link's role; someone already in keeps the role they have (a link never changes or raises a role), and the owner is never added as a member.
- **People**: the owner changes a member's role and removes members (`lib/members.ts`); the owner isn't a member row, so no member action can touch them. A member can leave; the owner can't (they delete the cookbook instead). Leaving or removal keeps the person's recipes and cook log, and so does deleting their account (the rows stay, by “Someone”); deleting an account deletes the cookbooks it owns, for everyone (auth.md). The people list carries display names and roles only.
- **Activity** (`lib/activity/data.ts`, the cookbook page's "Recent activity", shown once a cookbook has members): derived from existing rows, never an events table, so a deleted recipe or log entry or a departed member's join drops out with its row (their recipes and cooks stay, as above). `getCookbookActivity` answers `null` to anyone who can't `read`, and every one of its queries repeats the decision with `canReadCookbookSql` (`lib/access.ts`, also used by search) so a stale check reads nothing. It carries display names, recipe titles, cook days and ratings only: no email, no log notes.

## Privacy

- **Redirects after sign-in** go through `safeNextPath` (`lib/safeRedirect.ts`): a local path, or an absolute URL only on this request's own origin (`requestOrigin()`), since Auth.js passes `callbackUrl` absolute.
- **Never expose a user's email** to another user: not in an API answer, a page, an error or a log. People are named by their display name (set on `/welcome` at first sign-in, `lib/displayName.ts`).
- **The session carries id, name and image only** (`sessionPayload`, `lib/sessionPayload.ts`): built fresh from the user row, never spread from the session row (which holds the token) and never with the email. `test/unit/sessionPayload.test.ts` and the sign-in E2E pin it.
- **Logs and error reports carry no personal data** (emails, names, tokens, recipe content). Sentry events and breadcrumbs pass `lib/sentry/scrub.ts` before they leave the process (see backend.md).
