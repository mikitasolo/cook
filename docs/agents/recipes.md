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
