import { parseIngredientLine, parseStepBlock } from '@/lib/recipes/parseIngredients';
import { normalizeTag, TAG_LENGTH_MAX, TAG_MAX } from '@/lib/recipes/search';
import { LIMITS, type IngredientLine, type StepLine } from '@/lib/recipes/types';

/**
 * Reads a recipe out of a web page's schema.org `Recipe` JSON-LD, which most
 * recipe sites publish for search engines. Nothing else on the page is
 * guessed at: no JSON-LD recipe, no import ("couldn't find a recipe").
 *
 * The result fills the new-recipe form for the person to check; it's never
 * saved from here. Like the form, numbers stay text and quantities stay as
 * the site wrote them (split by `parseIngredientLine`, which never loses text).
 */
export interface ImportedRecipe {
  title: string;
  description: string;
  servings: string;
  prepMinutes: string;
  cookMinutes: string;
  ingredients: IngredientLine[];
  steps: StepLine[];
  notes: string;
  sourceUrl: string;
  tags: string[];
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const MAX_DEPTH = 8;
/** JSON-LD blocks read per page; real pages have a handful. */
const MAX_BLOCKS = 50;

/** Every `<script type="application/ld+json">` block that parses. */
export function jsonLdBlocks(html: string): Json[] {
  const blocks: Json[] = [];
  // One forward scan. A single lazy regex for the whole block would rescan the
  // rest of the page for every unclosed opener (quadratic on a hostile page).
  const opener = /<script\b/gi;
  const closer = /<\/script/gi;
  while (blocks.length < MAX_BLOCKS && opener.exec(html)) {
    const tagStart = opener.lastIndex;
    const tagEnd = html.indexOf('>', tagStart);
    if (tagEnd < 0) break;
    closer.lastIndex = tagEnd;
    if (!closer.exec(html)) break;
    const close = closer.lastIndex - '</script'.length;
    opener.lastIndex = closer.lastIndex;
    const attributes = html.slice(tagStart, tagEnd);
    if (!/\btype\s*=\s*["']?application\/ld\+json\b/i.test(attributes)) continue;
    const body = html
      .slice(tagEnd + 1, close)
      .trim()
      .replace(/^<!--/, '')
      .replace(/-->$/, '')
      .replace(/^\/\/\s*<!\[CDATA\[/, '')
      .replace(/\/\/\s*\]\]>$/, '')
      .trim();
    try {
      blocks.push(JSON.parse(body) as Json);
    } catch {
      // A broken block (some sites ship them): skip it, keep looking.
    }
  }
  return blocks;
}

function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecipeType(type: Json | undefined): boolean {
  const types = Array.isArray(type) ? type : [type];
  return types.some(
    (t) => typeof t === 'string' && /(?:^|[/:#])Recipe$/.test(t.trim()) // "Recipe", "schema:Recipe", "https://schema.org/Recipe"
  );
}

/** The first Recipe node: top level, in an array, in `@graph`, or as `mainEntity`. */
export function findRecipeNode(node: Json | undefined, depth = 0): JsonObject | null {
  if (depth > MAX_DEPTH || node === undefined) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeNode(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (!isObject(node)) return null;
  if (isRecipeType(node['@type'])) return node;
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    const found = findRecipeNode(node[key], depth + 1);
    if (found) return found;
  }
  return null;
}

/** The page's recipe, or null when it has none worth importing. */
export function recipeFromHtml(
  html: string,
  sourceUrl: string,
  makeId: () => string = () => crypto.randomUUID()
): ImportedRecipe | null {
  return recipePageFromHtml(html, sourceUrl, makeId)?.recipe ?? null;
}

/**
 * The page's recipe and the address of its photo (`imageUrl`, null when it
 * lists none we'd fetch). The address is for the server to fetch and re-host;
 * it never reaches the form, so the browser never loads it (no hotlinking).
 */
export function recipePageFromHtml(
  html: string,
  sourceUrl: string,
  makeId: () => string = () => crypto.randomUUID()
): { recipe: ImportedRecipe; imageUrl: string | null } | null {
  for (const block of jsonLdBlocks(html)) {
    const node = findRecipeNode(block);
    if (!node) continue;
    const recipe = recipeFromNode(node, sourceUrl, makeId);
    if (recipe) {
      return { recipe, imageUrl: recipeImageUrl(node.image, sourceUrl, graphNodes(block)) };
    }
  }
  return null;
}

/** The block's nodes by `@id` (top level, a list, or `@graph`), for `image` references. */
function graphNodes(block: Json): Map<string, JsonObject> {
  const byId = new Map<string, JsonObject>();
  const top = Array.isArray(block) ? block : [block];
  for (const item of top) {
    const nodes =
      isObject(item) && Array.isArray(item['@graph']) ? [item, ...item['@graph']] : [item];
    for (const node of nodes) {
      if (isObject(node) && typeof node['@id'] === 'string' && !byId.has(node['@id'])) {
        byId.set(node['@id'], node);
      }
    }
  }
  return byId;
}

/** Image entries looked at; real pages list one to a handful. */
const MAX_IMAGES = 20;

/**
 * The recipe's photo from its `image`: a URL, an `ImageObject` (`url` or
 * `contentUrl`, maybe `width` and `height`), or a list of either. The largest
 * listed by its stated size, else the first. An `{ "@id": … }` reference is
 * looked up in the block's other nodes (`graph`; Yoast-style pages do this).
 * Relative addresses resolve against the page; only https ones count (the
 * fetch guard checks the rest).
 */
export function recipeImageUrl(
  value: Json | undefined,
  pageUrl: string,
  graph: Map<string, JsonObject> = new Map()
): string | null {
  const candidates: { url: string; area: number }[] = [];
  const add = (entry: Json | undefined) => {
    if (candidates.length >= MAX_IMAGES) return;
    let item = entry;
    if (isObject(item) && !item.url && !item.contentUrl && typeof item['@id'] === 'string') {
      item = graph.get(item['@id']) ?? item;
    }
    let raw = '';
    let area = 0;
    if (typeof item === 'string') raw = firstText(item);
    else if (isObject(item)) {
      raw = firstText(item.url) || firstText(item.contentUrl);
      area = dimension(item.width) * dimension(item.height);
    }
    if (!raw) return;
    let url: URL;
    try {
      url = new URL(raw.trim(), pageUrl);
    } catch {
      return;
    }
    if (url.protocol !== 'https:') return;
    candidates.push({ url: url.href, area });
  };
  for (const item of Array.isArray(value) ? value : [value]) add(item);
  if (!candidates.length) return null;
  // Stable: with no sizes given (or equal ones) the first listed wins.
  return candidates.reduce((best, next) => (next.area > best.area ? next : best)).url;
}

/** A stated pixel size: 1200, "1200", "1200px" or `{ "value": 1200 }`; 0 when unknown. */
function dimension(value: Json | undefined): number {
  const raw = isObject(value) ? value.value : value;
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? parseFloat(raw) : NaN;
  return Number.isFinite(n) && n > 0 && n < 100_000 ? n : 0;
}

export function recipeFromNode(
  node: JsonObject,
  sourceUrl: string,
  makeId: () => string
): ImportedRecipe | null {
  const title = oneLine(firstText(node.name) || firstText(node.headline));
  const ingredients = ingredientLines(node.recipeIngredient ?? node.ingredients, makeId);
  const steps = stepLines(node.recipeInstructions, makeId, 0);
  if (!title && !ingredients.length && !steps.length) return null;

  return {
    title,
    description: oneLine(firstText(node.description)),
    servings: servingsOf(node.recipeYield),
    prepMinutes: minutesText(node.prepTime),
    cookMinutes: minutesText(node.cookTime),
    ingredients,
    steps,
    notes: '',
    sourceUrl,
    tags: tagsOf([node.recipeCategory, node.recipeCuisine]),
  };
}

/**
 * Shortens what wouldn't fit the recipe's limits (`LIMITS`), so the imported
 * form can be saved as it is; `shortened` says whether anything was cut, for
 * the form to tell the person. Text ends in "…" where it was cut.
 */
export function fitToLimits(recipe: ImportedRecipe): {
  recipe: ImportedRecipe;
  shortened: boolean;
} {
  let shortened = false;
  const cut = (text: string, max: number) => {
    if (text.length <= max) return text;
    shortened = true;
    return `${text.slice(0, max - 1).trimEnd()}…`;
  };
  const cutOrNull = (text: string | null, max: number) => (text === null ? null : cut(text, max));
  const lines = <T>(list: T[], max: number) => {
    if (list.length <= max) return list;
    shortened = true;
    return list.slice(0, max);
  };

  const fitted: ImportedRecipe = {
    ...recipe,
    title: cut(recipe.title, LIMITS.title),
    description: cut(recipe.description, LIMITS.description),
    ingredients: lines(recipe.ingredients, LIMITS.ingredientLines).map((line) =>
      line.kind === 'section'
        ? { ...line, title: cut(line.title, SECTION_TITLE_MAX) }
        : {
            ...line,
            quantity: cutOrNull(line.quantity, QUANTITY_MAX),
            unit: cutOrNull(line.unit, UNIT_MAX),
            name: cut(line.name, LIMITS.lineText),
            note: cutOrNull(line.note, LIMITS.lineText),
          }
    ),
    steps: lines(recipe.steps, LIMITS.stepLines).map((line) =>
      line.kind === 'section'
        ? { ...line, title: cut(line.title, SECTION_TITLE_MAX) }
        : { ...line, text: cut(line.text, LIMITS.stepText) }
    ),
    sourceUrl: recipe.sourceUrl.length <= LIMITS.url ? recipe.sourceUrl : '',
  };
  return { recipe: fitted, shortened };
}

// The ingredient and section limits in recipeInputSchema (types.ts).
const SECTION_TITLE_MAX = 80;
const QUANTITY_MAX = 20;
const UNIT_MAX = 30;

/** A string, or the first string of an array (some sites wrap names in one). */
function firstText(value: Json | undefined): string {
  if (typeof value === 'string') return cleanText(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = firstText(item);
      if (text) return text;
    }
  }
  return '';
}

function ingredientLines(value: Json | undefined, makeId: () => string): IngredientLine[] {
  const raw = Array.isArray(value) ? value : value === undefined ? [] : [value];
  const lines: IngredientLine[] = [];
  for (const item of raw) {
    // Some sites put several lines in one string.
    const text =
      typeof item === 'string'
        ? cleanText(item)
        : isObject(item)
          ? firstText(item.text) || firstText(item.name)
          : '';
    for (const part of text.split('\n')) {
      const line = oneLine(part);
      if (!line) continue;
      if (/:$/.test(line) && line.length <= 80) {
        lines.push({ kind: 'section', id: makeId(), title: line.replace(/:+$/, '').trim() });
      } else {
        lines.push({ kind: 'item', id: makeId(), ...parseIngredientLine(line) });
      }
    }
  }
  return lines;
}

/**
 * `recipeInstructions`: one text (split like a paste), a list of strings, of
 * `HowToStep`s (`text`, else `name`), or of `HowToSection`s whose
 * `itemListElement` holds steps; an `ItemList` too.
 */
function stepLines(value: Json | undefined, makeId: () => string, depth: number): StepLine[] {
  if (value === undefined || value === null || depth > MAX_DEPTH) return [];
  if (typeof value === 'string') return parseStepBlock(cleanText(value), makeId);
  if (Array.isArray(value)) return value.flatMap((item) => stepLines(item, makeId, depth + 1));
  if (!isObject(value)) return [];

  const types = [value['@type']].flat();
  const isSection = types.some((t) => typeof t === 'string' && /HowToSection$/.test(t));
  if (isSection || (value.itemListElement !== undefined && !value.text)) {
    const title = isSection ? oneLine(firstText(value.name)).slice(0, 80) : '';
    const heading: StepLine[] = title ? [{ kind: 'section', id: makeId(), title }] : [];
    const inner = stepLines(value.itemListElement, makeId, depth + 1);
    return inner.length ? [...heading, ...inner] : [];
  }
  const text = firstText(value.text) || firstText(value.name);
  return text ? [{ kind: 'step', id: makeId(), text: text.trim() }] : [];
}

/** "4", 4, "4 servings", ["4", "4 servings"], "Serves 4–6" → "4". */
function servingsOf(value: Json | undefined): string {
  const items = Array.isArray(value) ? value : [value];
  for (const item of items) {
    const n =
      typeof item === 'number'
        ? item
        : typeof item === 'string'
          ? Number(item.match(/\d+/)?.[0])
          : NaN;
    if (Number.isInteger(n) && n >= 1 && n <= LIMITS.servings) return String(n);
  }
  return '';
}

/** An ISO 8601 duration ("PT1H30M", "P0DT0H20M", "PT90M") in whole minutes. */
export function durationMinutes(value: Json | undefined): number | null {
  if (typeof value !== 'string') return null;
  const match = value
    .trim()
    .toUpperCase()
    .match(
      /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/
    );
  if (!match || value.trim().toUpperCase() === 'P' || /T$/i.test(value.trim())) return null;
  const [, d = '0', h = '0', m = '0', s = '0'] = match;
  const minutes = Math.round(Number(d) * 1440 + Number(h) * 60 + Number(m) + Number(s) / 60);
  return Number.isFinite(minutes) ? minutes : null;
}

function minutesText(value: Json | undefined): string {
  const minutes = durationMinutes(value);
  return minutes !== null && minutes > 0 && minutes <= LIMITS.minutes ? String(minutes) : '';
}

/** Category and cuisine ("Dessert", "Italian"); comma lists split. */
function tagsOf(values: (Json | undefined)[]): string[] {
  const tags = values
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .flatMap((value) => (typeof value === 'string' ? cleanText(value).split(',') : []))
    .map((tag) => normalizeTag(oneLine(tag)))
    .filter((tag) => tag && tag.length <= TAG_LENGTH_MAX);
  return [...new Set(tags)].slice(0, TAG_MAX);
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  deg: '°',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  frac13: '⅓',
  frac23: '⅔',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  times: '×',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]\w*);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Text shaped like an HTML tag: "<" followed straight by a letter. */
const TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi;

/**
 * Plain text from a JSON-LD string: entities decoded (some sites double-encode,
 * so twice), tags dropped with `<br>` and block ends kept as line breaks. Only
 * tag-shaped text goes, so "reads < 70°C, rest > 5 min" keeps every word.
 */
export function cleanText(value: string): string {
  const decoded = decodeEntities(decodeEntities(value));
  return decoded
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|li|div|h\d)>/gi, '\n')
    .replace(TAG, '')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
