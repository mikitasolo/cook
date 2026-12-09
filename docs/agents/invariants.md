# Domain invariants

Correctness and privacy rules that cut across every area. Never regress them; a change that needs to bend one asks the operator first.

## Access

- **One decision point.** Whether someone may open, edit or manage a cookbook, and anything inside it (recipes, photos, cook log), is decided by `lib/access.ts`: `getCookbookAccess` answers `owner`, `editor`, `viewer` or `null`; `can(role, action)` maps the four actions (`read`, `log`, `editRecipes`, `manage`); `authorizeCookbook` does both. Pages, routes and server actions call it; they never read `cookbook_members` themselves. `test/api/access.test.ts` pins the role × action matrix.
- **Roles.** A cookbook has exactly one owner, by construction: `cookbooks.owner_id`, never a member row. Members (`cookbook_members`, role `editor` or `viewer`, a CHECK constraint) are viewers (read, log cooks, rate) or editors (also add, edit and delete recipes). Only the owner manages members, invites, the name and deletion.
- **Not found means not found.** A cookbook, recipe or log entry the caller can't open answers exactly like one that doesn't exist: pages call `notFound()` (the cookbook `not-found.tsx` says "may have been deleted, or isn't shared with you"), actions answer one "isn't available any more" message for both. Only someone who can open it may learn they lack a permission ("Only the owner can do that.").
- **Server actions authorize themselves**: each one reads the session and calls `authorizeCookbook` for its own action, whatever page it was called from. Every action gets an API test per role (owner, editor, viewer, stranger, missing).
- **Deleting a cookbook** deletes everything in it through `ON DELETE CASCADE` from every child table; a new table under a cookbook must cascade too. Typing the name confirms it (`confirmsName`).

## Privacy

- **Never expose a user's email** to another user: not in an API answer, a page, an error or a log. People are named by their display name (set on `/welcome` at first sign-in, `lib/displayName.ts`).
- **The session carries id, name and image only** (`sessionPayload`, `lib/sessionPayload.ts`): built fresh from the user row, never spread from the session row (which holds the token) and never with the email. `test/unit/sessionPayload.test.ts` and the sign-in E2E pin it.
- **Logs carry no personal data** (emails, names, tokens, recipe content).
