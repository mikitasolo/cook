/**
 * Search text and tags: one normalisation for what's stored and what's typed,
 * so "Ёлка", "ёлка" and "елка" match, as do full-width and composed forms.
 */
export function normalizeForSearch(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** The words a search must all match, at most 8, each escaped for LIKE. */
export function searchWords(query: string): string[] {
  return normalizeForSearch(query)
    .split(' ')
    .filter(Boolean)
    .slice(0, 8)
    .map((word) => word.replace(/[\\%_]/g, (c) => `\\${c}`));
}

interface Searchable {
  title: string;
  description: string | null;
  tags: string[];
  ingredients: { kind: string; name?: string }[];
}

/** What a recipe is found by: its title, description, tags and ingredient names. */
export function buildSearchText(recipe: Searchable): string {
  const ingredientNames = recipe.ingredients
    .filter((line) => line.kind === 'item' && line.name)
    .map((line) => line.name as string);
  return normalizeForSearch(
    [recipe.title, recipe.description ?? '', ...recipe.tags, ...ingredientNames].join(' ')
  );
}

export const TAG_MAX = 10;
export const TAG_LENGTH_MAX = 30;

/** A tag as stored: normalised like search text, no leading "#". */
export function normalizeTag(value: string): string {
  return normalizeForSearch(value.replace(/^#+/, ''));
}
