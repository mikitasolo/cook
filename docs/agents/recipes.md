# Recipes

## Model

- A recipe belongs to exactly one cookbook (`recipes.cookbook_id`, `ON DELETE CASCADE`) and is opened only through `getRecipeForUser` (`lib/recipes/data.ts`), which answers the recipe plus the caller's cookbook access, or `null` for missing and not-shared alike. `created_by` is `ON DELETE SET NULL`: a recipe outlives its author's account.
- **Ingredients and steps are ordered JSON arrays** (`jsonb`), saved whole with the recipe. Each line has a client-made `id` (stable keys for editing and reordering). Ingredient lines are `item` (`quantity`, `unit`, `name`, `note`) or `section` (`title`); step lines are `step` (`text`, line breaks kept) or `section`.
- **Quantities are text as typed** ("1½", "2–3", "0,5"): nothing a person wrote is lost. Scaling (COOK-13) parses them; never coerce them to numbers on save.
- **One validator**: `recipeInputSchema` (`lib/recipes/types.ts`) normalises (trim, collapse spaces, empty → null) and limits every field (`LIMITS`); `fieldErrors` maps issues to paths like `ingredients.3.name` that the form shows beside the right control. The source URL is http(s) only and is rendered with `rel="noopener noreferrer nofollow"`.

## Pasting

- `parseIngredientBlock` / `parseIngredientLine` (`lib/recipes/parseIngredients.ts`) split pasted text into lines and guess quantity, unit (English and Russian units, whole words only), name and note (after a comma or in brackets). A line ending in ":" is a section. A guess must never lose text: if nothing is left for the name, the whole line becomes the name. New unit spellings go in `UNITS` with a test.
- `parseStepBlock` splits numbered lines or blank-line paragraphs.
- Pasting several lines into one ingredient field spreads them over new lines; "Paste a list" / "Paste steps" do the same from a dialog.

## Importing from a web page

- **Fills the form, never saves.** "Import from a web page" on the new-recipe page (`NewRecipe`) calls `importRecipeAction`, which answers an `ImportedRecipe` that replaces the form's draft; the person checks it and saves as usual (`createRecipeAction`, with all its checks). Only someone with `editRecipes` on the cookbook can import (a viewer, stranger or missing cookbook is refused before any fetch, strangers and missing alike); limited per person by `recipeImport`.
- **Recipe data is schema.org `Recipe` JSON-LD only** (`lib/recipeImport/jsonLd.ts`): found at the top level, in arrays, in `@graph` or as `mainEntity`, with `@type` a string, an array or a full URL. Ingredient strings go through `parseIngredientLine` (quantities as written), instructions through `parseStepBlock` or `HowToStep` / `HowToSection` / `ItemList`; ISO 8601 durations become minutes; yield's first whole number becomes servings; `recipeCategory` and `recipeCuisine` become tags (SEO `keywords` are left out). Entities are decoded and only tag-shaped text is stripped ("< 70°C" survives). Blocks are found with one forward scan (no backtracking regex over the page), 50 at most. `fitToLimits` shortens anything over the recipe's `LIMITS` (text ends in "…", extra lines dropped) so the form saves as imported, and the form says when it did; the imported form counts as unsaved (`startDirty`). No JSON-LD recipe → "Couldn't find a recipe" (no guessing from the page's markup). Photos aren't imported (COOK-28).
- **SSRF guard** (`lib/recipeImport/addressGuard.ts`, `fetchPage.ts`): the server fetches only `https:` on the default port, without credentials in the URL, to a public IP literal or a dotted name that isn't a local-network suffix. Names are resolved inside the request (`publicLookup` as `https.request`'s `lookup`, `agent: false`), and refused if **any** answer isn't public, so the checked address is the dialled one (no DNS-rebinding gap). Non-public means private, loopback, link-local (cloud metadata), CGNAT, reserved, multicast, documentation; in IPv6 only 2000::/3 minus its special ranges, with IPv4-mapped and NAT64 addresses judged by their IPv4 address. Redirects are followed by hand (5 max), each target re-checked. One 10 s deadline, HTML / XHTML only, 3 MB cap on the **decompressed** body, charset from the header or a `<meta>`.
- **Logs** (`recipe_import`) carry the host and the outcome, never the URL (its path or query can name a person).

## Editing

- `RecipeForm` keeps a draft (numbers as typed), drops rows the person never filled in on save, and shows the server's field errors in place with a focused summary.
- Lines reorder with `LineList`: drag the handle (pointer), ↑/↓ on the handle (keyboard, announced in a live region), or Move up / Move down in the row's menu (touch).
- Unsaved changes: closing or reloading the tab asks (`beforeunload`); Cancel, any same-origin link (header, account menu) and the back button ask through one "Discard your changes?" dialog (`useLeaveGuard`: a capture-phase click listener plus one history sentinel entry; a save is exempt via `saving`). Discarding hands back unsaved photo uploads.
- Creating needs `editRecipes` on the cookbook; viewers get the cookbook's not-found on the new-recipe page and never see Edit or Delete.

## Copying to another cookbook

- **Two cookbooks, two checks, both in `copyRecipeAction`**: the source recipe through `getRecipeForUser` plus `read` (any role), checked **first**, so a recipe the caller can't open answers "isn't available any more" whatever the target; then `authorizeCookbook(target, 'editRecipes')` (a target they can't open answers like a missing one; a viewer of it hears "You can only copy into a cookbook you can add recipes to"). The source's own cookbook is refused as a target.
- **Re-checked in the write's transaction**: the source is re-read there (so the copy has its current content, and a source lost since the first check copies nothing), and `authorizeCookbook` on the target runs again after the insert, rolling back if the role is gone; a target deleted in between (FK 23503) answers like a missing one. These are re-checks, not locks: a role removed after the re-check commits is ordered after the copy, as with any recipe saved just before.
- **What's copied** (`copyRecipe`, `lib/recipes/data.ts`): title, description, servings, times, ingredients, steps, notes, source URL and tags, through `createRecipe` (so `search_text` is rebuilt by `buildSearchText`), as a new recipe `created_by` the copier. Independent of the original: editing or deleting either leaves the other.
- **Not copied**: photos (no photo rows or files are ever shared between recipes; copying the files is COOK-33), the cook log, and where it came from.
- **UI**: `CopyRecipe` (`components/recipes/`), a "More recipe actions" menu on the recipe page with "Copy to another cookbook", shown to anyone who can read the recipe when `copyTargets` (`lib/cookbooks.ts`: every other cookbook where their role `can` `editRecipes`, their own first, shared ones labelled with the owner's display name) isn't empty. A `Dialog` with a native `Select`; success opens the copy.

## Reading

- The recipe page is for a phone in a kitchen: `text-lg` ingredients and steps, numbered steps, ingredients you can tick off (screen-only state, not saved), facts (serves, prep, cook, total) in one row. On wide screens ingredients stay in a sticky left column.

## Scaling and unit conversion

- **Display only, never saved.** `lib/recipes/scale.ts` computes what to show from the stored text quantity and unit (which stay as typed); nothing is written back. `ScaledIngredients` (`components/recipes/`) is the servings stepper + units select above `IngredientChecklist`, used on the recipe page and in cook mode; the choice is kept in `localStorage` under `cook:scale:<recipeId>`. No `servings` on the recipe: no stepper (the units select still works).
- **Conservative parse** (`parseQuantity`): integers, `.`/`,` decimals, fractions, unicode fractions, mixed numbers, ranges (`-`, `–`, `to`, `до`). The whole text must be understood, otherwise the line is shown exactly as typed (unit too). "1,500" and "1-1/2" are deliberately not parsed.
- **Format** (`formatNumber`): nice fractions (⅛ ¼ ⅓ ⅜ ½ ⅝ ⅔ ¾ ⅞, "1½") under 10, halves to 20, whole numbers above; a quantity written with a decimal comma comes back as decimals.
- **Units**: metric (g kg ml l) and US (tsp tbsp fl oz cup oz lb) in English and Russian abbreviations (г, кг, мл, л, ч. л., ст. л., стакан, фунт…). Converting picks the unit that fits the amount (1000 ml → l, 4 tbsp → ¼ cup); a unit of the chosen system is only scaled; unknown units are scaled, never converted. Add aliases to `ALIASES`.

## Shopping list

- **Per person, per browser, never in the database** (v1, keyed by user id so a shared browser never shows another person's list): the list is a JSON array in `localStorage` under `cook:shopping-list:<userId>` (`lib/useShoppingList.ts`, validated on read by `parseShoppingList`; anything unreadable is an empty list). It holds ingredient text only, never a recipe id, so it can't leak a recipe someone later loses access to. A synced list would need a table that cascades with its owner.
- **Add** (`addRecipeToList`, `lib/shoppingList.ts`) takes the lines as scaled by the servings on screen (`displayAmount`, units as written). **Merge conservatively**: only the same name and note (case and spacing ignored), the same unit (plural and dots ignored, no conversion: g and kg stay apart) and both amounts numbers or ranges we parse, or both empty. Anything else is a separate line, so nothing typed is lost; a merged line that was ticked comes back unticked. At most 300 lines.
- UI: "Add to shopping list" under the recipe's ingredients (`AddToShoppingList`), the basket link in the header, `/shopping-list` (`ShoppingList`): tick, remove, Clear ticked, Clear all (confirmed).

## Cook mode

- `/recipes/[id]/cook` (`components/cookMode/`): opened through `getRecipeForUser` like the recipe page (not found → 404); anyone who can read the recipe may use it, and the final "I cooked this" shows only if they can `log`. Entry point is the "Cook mode" link on the recipe page.
- One step per screen (`buildCookSteps`, `moveStep`, `swipeDelta` in `lib/recipes/cookMode.ts`); ← / → and swipes move (arrows are ignored inside dialogs and form controls); the screen after the last step is "All done".
- **Client-only state, never saved to the database**: ingredient ticks live in `localStorage` under `cook:ticks:<recipeId>`, shared with the recipe page's `IngredientChecklist` (`storageKey`). Timers are in memory.
- `detectTimers` offers a timer for each duration in a step ("20 minutes", "10–15 min", "1½ hours", Russian units); a range takes its longer end. `useWakeLock` asks for a Screen Wake Lock, re-asks when the tab is shown again, and does nothing where unsupported or refused.

## Cook log

- **`cook_logs`**: one row per time a recipe was made: `cooked_on` (a calendar date, Postgres `date`, `lib/calendarDate.ts`), optional `rating` 1–5 (CHECK), optional notes. Deleted with the recipe; if the cook's account goes the entry stays, shown as "Someone" (`user_id` SET NULL).
- **Who may do what** (`canChangeLog`, `lib/cookLog/data.ts`): anyone who can open the cookbook logs (`log`, viewers included); you edit only your own entries; you delete your own, and the cookbook's owner may delete anyone's. Strangers get the same answer as a missing entry.
- **Dates**: the dialog defaults to the viewer's today (their time zone); the server refuses anything later than its UTC today plus one day (people ahead of UTC), or before 1900. Show dates with `formatCalendarDate` ("9 Dec", year only when it isn't this year); never parse one into a local `Date`.
- **Stats are derived, never stored**: `cookStats` gives times cooked, last day, the average of _rated_ entries (one decimal) and how many were rated, for one recipe or a whole grid in one grouped query. The recipe page shows "Cooked N times · last on …" and ★ average; cards show ★ average and "Cooked 7 Dec" (or the ingredient count before the first cook).
- **Photos** (COOK-26): an entry carries up to `MAX_LOG_PHOTOS` (3) photos from the shared pipeline (`photos.cook_log_id`, attached by id with `setLogPhotos` in the add / edit transaction; see backend.md). Only whoever may edit the entry attaches or removes them (`canChangeLog(…, 'edit')`: its author); anyone who can open the cookbook sees them as thumbnails in the history, each linking to the full photo. The dialog uses `PhotosEditor` without a cover (`cover={false}`) and hands back its unsaved uploads when closed. Deleting the entry, its recipe or its cookbook frees the files.
- **Rating input** is `StarRating` (`components/ui/`): a radio group, arrows move and select, picking the selected star again clears it; shown ratings use `Stars` / `RatingBadge`, each with a text alternative.

## Tags and search

- **Tags** are a `text[]` on the recipe (GIN index): normalised by `normalizeTag` (lowercase, NFKC, ё→е, no leading "#"), duplicates dropped, at most 10 of up to 30 characters (`recipeInputSchema`). `TagInput` adds on Enter, comma or leaving the field, removes with Backspace or ×, and suggests the cookbook's own tags through a native `<datalist>` (`cookbookTags`, most used first).
- **Filter and sort** a cookbook in the URL (`?tag=…&sort=name|cooked|rating`, default newest): `TagChips` are links (the active one links back to everything), `SortSelect` replaces the URL. Sorting is in memory (`sortRecipes`): a cookbook is family-sized.
- **Search** (`/search?q=…`, a plain GET form, linked from the header) uses `searchRecipes`: every word of the query (at most 8, LIKE wildcards escaped) must appear in the recipe's `search_text`; title matches first; **only cookbooks the searcher can open**, decided inside the same query. `search_text` is title + description + tags + ingredient names through `normalizeForSearch`, written on every save by `createRecipe` / `updateRecipe` (`buildSearchText`), and backfilled by migration 0006. Why not full-text + trigram: stemming dictionaries don't fit mixed Russian/English recipes, and `pg_trgm` would need an extension in PGlite, tests and Neon; a trigram GIN index on `search_text` can be added later without changing the query.
