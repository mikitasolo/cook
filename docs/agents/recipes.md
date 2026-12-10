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

## Editing

- `RecipeForm` keeps a draft (numbers as typed), drops rows the person never filled in on save, and shows the server's field errors in place with a focused summary.
- Lines reorder with `LineList`: drag the handle (pointer), ↑/↓ on the handle (keyboard, announced in a live region), or Move up / Move down in the row's menu (touch).
- Unsaved changes: closing or reloading the tab asks (`beforeunload`); Cancel asks through a "Discard your changes?" dialog. In-app navigation elsewhere (the header) isn't guarded yet.
- Creating needs `editRecipes` on the cookbook; viewers get the cookbook's not-found on the new-recipe page and never see Edit or Delete.

## Reading

- The recipe page is for a phone in a kitchen: `text-lg` ingredients and steps, numbered steps, ingredients you can tick off (screen-only state, not saved), facts (serves, prep, cook, total) in one row. On wide screens ingredients stay in a sticky left column.

## Scaling and unit conversion

- **Display only, never saved.** `lib/recipes/scale.ts` computes what to show from the stored text quantity and unit (which stay as typed); nothing is written back. `ScaledIngredients` (`components/recipes/`) is the servings stepper + units select above `IngredientChecklist`, used on the recipe page and in cook mode; the choice is kept in `localStorage` under `cook:scale:<recipeId>`. No `servings` on the recipe: no stepper (the units select still works).
- **Conservative parse** (`parseQuantity`): integers, `.`/`,` decimals, fractions, unicode fractions, mixed numbers, ranges (`-`, `–`, `to`, `до`). The whole text must be understood, otherwise the line is shown exactly as typed (unit too). "1,500" and "1-1/2" are deliberately not parsed.
- **Format** (`formatNumber`): nice fractions (⅛ ¼ ⅓ ⅜ ½ ⅝ ⅔ ¾ ⅞, "1½") under 10, halves to 20, whole numbers above; a quantity written with a decimal comma comes back as decimals.
- **Units**: metric (g kg ml l) and US (tsp tbsp fl oz cup oz lb) in English and Russian abbreviations (г, кг, мл, л, ч. л., ст. л., стакан, фунт…). Converting picks the unit that fits the amount (1000 ml → l, 4 tbsp → ¼ cup); a unit of the chosen system is only scaled; unknown units are scaled, never converted. Add aliases to `ALIASES`.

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
- **Rating input** is `StarRating` (`components/ui/`): a radio group, arrows move and select, picking the selected star again clears it; shown ratings use `Stars` / `RatingBadge`, each with a text alternative.

## Tags and search

- **Tags** are a `text[]` on the recipe (GIN index): normalised by `normalizeTag` (lowercase, NFKC, ё→е, no leading "#"), duplicates dropped, at most 10 of up to 30 characters (`recipeInputSchema`). `TagInput` adds on Enter, comma or leaving the field, removes with Backspace or ×, and suggests the cookbook's own tags through a native `<datalist>` (`cookbookTags`, most used first).
- **Filter and sort** a cookbook in the URL (`?tag=…&sort=name|cooked|rating`, default newest): `TagChips` are links (the active one links back to everything), `SortSelect` replaces the URL. Sorting is in memory (`sortRecipes`): a cookbook is family-sized.
- **Search** (`/search?q=…`, a plain GET form, linked from the header) uses `searchRecipes`: every word of the query (at most 8, LIKE wildcards escaped) must appear in the recipe's `search_text`; title matches first; **only cookbooks the searcher can open**, decided inside the same query. `search_text` is title + description + tags + ingredient names through `normalizeForSearch`, written on every save by `createRecipe` / `updateRecipe` (`buildSearchText`), and backfilled by migration 0006. Why not full-text + trigram: stemming dictionaries don't fit mixed Russian/English recipes, and `pg_trgm` would need an extension in PGlite, tests and Neon; a trigram GIN index on `search_text` can be added later without changing the query.
