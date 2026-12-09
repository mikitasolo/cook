# Domain invariants

Correctness and privacy rules that cut across every area. Never regress them; a change that needs to bend one asks the operator first.

## Access

- **One decision point.** Whether someone may open, edit or manage a cookbook, and anything inside it (recipes, photos, cook log), is decided by a single helper (arrives with COOK-5) that answers `owner`, `editor`, `viewer` or nothing. Routes and server actions call it; they never re-derive access from raw membership rows.
- **Roles.** A cookbook has exactly one owner. Members are viewers (read, log cooks, rate) or editors (also add, edit and delete recipes). Only the owner manages members, invites, the cookbook's name and its deletion.
- **Not found means not found.** A cookbook, recipe or log entry the caller can't open answers the same 404 as one that doesn't exist, so nobody can probe for what exists.

## Privacy

- **Never expose a user's email** to another user: not in an API answer, a page, an error or a log. People are named by their display name.
- **Logs carry no personal data** (emails, names, tokens, recipe content).
