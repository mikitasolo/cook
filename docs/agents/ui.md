# UI & design

The look: **a well-used cookbook, not a dashboard.** Warm paper, espresso ink, one paprika accent, a bookish serif for titles. Calm, roomy, food photos first. If a screen could belong to any SaaS app, it's not done.

Every shared piece is on `/dev/ui` (local only; a 404 when deployed): check a change there in both themes before shipping it.

## Tokens (`app/globals.css`)

- **Colour** only through the token names: `paper` (page), `surface` (cards, fields, popovers), `surface-2` (hover, skeletons), `line` (dividers), `line-strong` (field and secondary-button borders), `ink` (text), `muted` (secondary text), `accent` / `accent-hover` / `accent-ink` / `accent-soft`, `success(-soft)`, `danger(-hover|-soft)`, `star` (ratings), `ring` (focus). **No raw palette classes** (`red-500`, `stone-200`…) and no hex in components. Each token has a light and a dark value; `test/unit/contrast.test.ts` reads them from the CSS and holds every text pair to 4.5:1 and the focus ring to 3:1 in both themes, so a new pairing gets a line there.
- **Dark** is a warm near-black (`#17130f`), never `#000`; the accent lightens and its text (`accent-ink`) darkens.
- **Type**: Literata (serif, `font-serif`) for `h1`–`h3`, recipe titles and the wordmark; Onest (`font-sans`) for everything else. Both cover Latin and Cyrillic; a new font must too. Sizes are the scale in `@theme` only: page title `text-3xl sm:text-4xl`, section `text-xl`, card title `text-lg`, body `text-base`, UI and meta `text-sm`, captions `text-xs`. No `text-[Npx]`.
- **Radii** `rounded-md` (controls), `rounded-lg` (popovers, small cards), `rounded-xl` (cards, dialogs, empty states). **Shadows** `shadow-card` (resting cards, primary button), `shadow-pop` (menus, dialogs, toasts).
- **Theme**: Light · Dark · System (default), in the account menu. The choice is in `localStorage` (`cook-theme`, System = nothing stored); `THEME_SCRIPT` (`lib/theme.ts`) sets `data-theme` on `<html>` before paint, and the `dark:` variant follows it.

## Kit (`components/ui/`)

Use these; never hand-build a copy.

- **`Button`**: `primary` (one per view: the main action), `secondary`, `ghost` (Cancel, quiet actions), `danger-soft` (starting a delete), `danger` (only the confirming button of a delete). Sizes `sm` 36px (toolbars), `md` 40px (dialogs, card actions), `lg` 44px (default: forms, page CTAs). `type="button"` by default. `pending` shows a spinner and blocks clicks; pair it with a pending label ("Saving…"). A link that looks like a button uses `buttonClassName()`.
- **`IconButton`**: icon-only, `label` required (it's the accessible name and tooltip).
- **Avatar initials** (account menu) are drawn with CSS `content: attr(data-initials)`, not text, so the button's accessible name ("Account") contains all its visible text (WCAG label in name). Trade-off: voice control can't target "OP".
- **`Field`** + **`Input`** / **`Textarea`** / **`Select`**: the Field gives the control its label, help and error, `aria-describedby` and `aria-invalid`. Fields type at 16px on phones (iOS zooms into anything smaller); never block zoom instead. `Select` is native on purpose (the phone's own picker).
- **`Dialog`**: every modal, on the native `<dialog>` (browser focus trap, inert page, Escape, focus back to the opener). Title, optional description, body, footer with Cancel then the primary action. `busy` blocks every way out while a write is in flight. Put `autoFocus` on what should take focus (Cancel for destructive confirmations).
- **`Menu`**: a menu of actions (WAI-ARIA menu button): Enter / Space / ↓ open on the first item, ↑ on the last; arrows wrap, Home / End; Escape and Tab close; choosing refocuses the trigger, then acts. Items, radio items (`menuitemradio`), labels and separators.
- **`EmptyState`**: every empty page, list or search, in a dashed frame; `tone="error"` (announced as an alert) with a Try again action for a failed read. A failed read is never shown as empty.
- **`Skeleton`**: loading placeholders that mirror the layout they stand in for.
- **`Toast`** (`useToast().showToast`): short confirmations, at most three, 4s (8s with an action), at most one action (Undo). Errors use `tone: 'error'`. The same message again replaces the earlier toast instead of stacking a copy (toasts with an action are never merged).
- **`StarRating`** / **`Stars`** / **`RatingBadge`**: picking and showing 1–5 star ratings (see recipes.md).
- **Long titles** wrap with `[overflow-wrap:break-word]`, never `anywhere` (which breaks words that would fit, "cookboo/k"); a page header with actions stacks under the title on phones.
- **`Icon`**: every icon, from Lucide only, in four sizes: `xs` 12, `sm` 16 (in sm/md controls, beside `text-sm`), `md` 18 (lg controls, icon buttons, menus), `lg` 24 (empty states). Never an inline `<svg>` or an emoji as an icon. Decorative unless given a `label`.
- **`CookbookCard`** (`components/cookbooks/`): a cookbook is a small cloth-bound book: portrait 3:4 cover in one of six cloth colours (`--cover-1…6`, picked from the id by `coverClass`, so a rename keeps it), stitched spine, serif title; two per row on phones, up to five on wide screens.
- **`Logo` / `LogoMark`** (`components/Logo.tsx`): the bowl mark, same drawing as `app/icon.svg`.

## Layout

- **Shell**: signed-in pages live under `app/(app)/` and get `AppHeader` (logo home, account menu: name, theme, sign out). Sign-in and welcome live under `app/(auth)/`: the mark and one centred card.
- **Page**: `<main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">`; a reading column (a recipe, a form) is `max-w-2xl`. Title, then a `text-lg text-muted` subtitle, then content `mt-8`–`mt-10`.
- **Rhythm**: form fields `space-y-4`; button groups `gap-3`; card grids `gap-5`, one column on phones.
- **Mobile first**: design at 390px, then widen. Tap targets at least 40px.

## Copy

- **Sentence case** everywhere ("Add recipe", "Delete this recipe?"). Only pending labels end in "…" ("Saving…"), never "...".
- **Warm and plain**, like a note on the fridge: "What are we cooking?", not "Welcome to your dashboard". No exclamation marks in errors; say what happened and what to do.
- **Name people by display name**, never email.

## Languages (English, Russian)

- **Strings live in `lib/i18n/messages/en.ts`** (the source and the fallback), translated in `ru.ts`. Keys are `area.thing`; `{name}` placeholders; a plural is `{ one, few, many, other }` picked by `count` with `Intl.PluralRules` (Russian needs `few` and `many`). A key missing from `ru` falls back to English, so screens can be converted gradually; a key missing from both shows the key.
- **Server components** use `await getT()` (`lib/i18n/server`), **client components** `useT()` (`lib/i18n/client`, fed by `LocaleProvider` in the root layout; English without one, as in tests). No URL prefixes.
- **The locale** is the `cook-locale` cookie (set by `setLocaleAction` from the account menu), else the best `Accept-Language` match, else English. `<html lang>` follows it. Dates go through `Intl` with the locale (`formatCalendarDate(date, year, locale)`).
- **Everything on screen is translated** except emails (English only). New copy goes into both catalogs; don't hard-code it. Presentational components rendered by both server and client code take an optional `t` prop (default English, `tEn`); client-only ones call `useT()`.
- **Server messages** (action errors, route answers) use `await getT()`. A message that comes from a zod schema stays an English constant there and is translated at the boundary with `t.text(message)` / `fieldErrors(error, t.text)` (`localizeText` matches the catalog's English text, and the `At most {n}` family by pattern). A new schema message needs a catalog entry with the same English text.
- **Plurals and numbers** are catalog plural messages (`{ one, few, many, other }`, every Russian form carries `{count}`); never `plural()`-style string building. Durations go through `formatMinutes(minutes, t)`, waits through `retryAfterText(seconds, t)`, dates through `formatCalendarDate(date, year, t.locale)`.

## Accessibility

- **Visible focus** on every control: the base `:focus-visible` ring (2px `ring`). Fields swap it for a border plus soft halo; never remove focus without showing it another way (`outline-hidden`, not `outline-none`).
- **Semantic HTML first**: real buttons, links and labels, headings in order, one `h1` per page.
- **`prefers-reduced-motion`** turns animation off globally.
- **Axe**: `e2e/a11y.public.spec.ts` scans the key screens in light and dark and fails on serious or critical violations. A new screen gets a line there.
