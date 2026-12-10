import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  cleanText,
  durationMinutes,
  findRecipeNode,
  fitToLimits,
  jsonLdBlocks,
  recipeFromHtml,
  recipeImageUrl,
  recipePageFromHtml,
} from '@/lib/recipeImport/jsonLd';
import { recipeInputSchema } from '@/lib/recipes/types';

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/recipeImport/${name}`, import.meta.url), 'utf8');

function ids() {
  let n = 0;
  return () => `id${++n}`;
}

describe('recipeFromHtml', () => {
  it('reads a Recipe out of an @graph, with sections, entities and HTML cleaned up', () => {
    const recipe = recipeFromHtml(fixture('graph.html'), 'https://blog.example/borscht', ids());
    expect(recipe).toEqual({
      title: "Grandma's borscht",
      description: 'Deep red, sweet & sour.',
      servings: '6',
      prepMinutes: '20',
      cookMinutes: '90',
      ingredients: [
        { kind: 'section', id: 'id1', title: 'For the soup' },
        { kind: 'item', id: 'id2', quantity: '3', unit: null, name: 'beets', note: 'grated' },
        { kind: 'item', id: 'id3', quantity: '1', unit: 'l', name: 'beef stock', note: null },
        { kind: 'item', id: 'id4', quantity: '1½', unit: 'tbsp', name: 'sugar', note: null },
        { kind: 'item', id: 'id5', quantity: null, unit: null, name: 'salt', note: 'to taste' },
      ],
      steps: [
        { kind: 'section', id: 'id6', title: 'Soup' },
        { kind: 'step', id: 'id7', text: 'Simmer the stock.' },
        { kind: 'step', id: 'id8', text: 'Add the beets & cook 20 minutes.' },
        { kind: 'section', id: 'id9', title: 'To serve' },
        { kind: 'step', id: 'id10', text: 'Serve with sour cream.' },
      ],
      notes: '',
      sourceUrl: 'https://blog.example/borscht',
      // Category and cuisine; SEO keywords are left out.
      tags: ['soup', 'ukrainian'],
    });
  });

  it('reads a Recipe from a top-level array, with a full schema.org type URL', () => {
    const recipe = recipeFromHtml(fixture('array.html'), 'https://example.ru/r', ids());
    expect(recipe?.title).toBe('Сырники');
    expect(recipe?.servings).toBe('4');
    expect(recipe?.prepMinutes).toBe('15');
    expect(recipe?.cookMinutes).toBe('10');
    // Quantities stay as written; one string with line breaks becomes lines.
    expect(recipe?.ingredients).toEqual([
      { kind: 'item', id: 'id1', quantity: '500', unit: 'г', name: 'творога', note: null },
      { kind: 'item', id: 'id2', quantity: '2', unit: null, name: 'яйца', note: null },
      { kind: 'item', id: 'id3', quantity: '3', unit: 'ст. л.', name: 'муки', note: null },
    ]);
    expect(recipe?.steps.map((s) => (s.kind === 'step' ? s.text : s.title))).toEqual([
      'Смешать творог с яйцами.',
      'Добавить муку.',
      'Обжарить.',
    ]);
  });

  it('finds a Recipe as a page’s mainEntity, inside an HTML comment, with an ItemList of steps', () => {
    const recipe = recipeFromHtml(fixture('main-entity.html'), 'https://x.example/p', ids());
    expect(recipe?.title).toBe('Pancakes');
    expect(recipe?.servings).toBe('4');
    // "10 minutes" isn't an ISO duration: left for the person rather than guessed.
    expect(recipe?.prepMinutes).toBe('');
    expect(recipe?.ingredients.map((l) => l.kind === 'item' && l.unit)).toEqual(['cups', null]);
    expect(recipe?.steps).toHaveLength(2);
  });

  it('answers null for a page without a usable Recipe', () => {
    expect(recipeFromHtml(fixture('no-recipe.html'), 'https://x.example/')).toBeNull();
    expect(recipeFromHtml('<html><body>2 eggs</body></html>', 'https://x.example/')).toBeNull();
  });

  it('gives a draft the recipe validator accepts', () => {
    for (const name of ['graph.html', 'array.html', 'main-entity.html']) {
      const recipe = recipeFromHtml(fixture(name), 'https://blog.example/r')!;
      expect(recipeInputSchema.safeParse(recipe).success).toBe(true);
    }
  });

  it('ignores servings and times out of range', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe',
      name: 'Odd',
      recipeYield: '0 servings',
      prepTime: 'PT0M',
      cookTime: 'P30D',
    })}</script>`;
    const recipe = recipeFromHtml(html, 'https://x.example/');
    expect(recipe).toMatchObject({ servings: '', prepMinutes: '', cookMinutes: '' });
  });
});

describe('recipePageFromHtml', () => {
  it('answers the recipe and its image address, which stays out of the recipe', () => {
    const found = recipePageFromHtml(fixture('graph.html'), 'https://blog.example/borscht', ids());
    expect(found?.imageUrl).toBe('https://blog.example/borscht.jpg');
    expect(found?.recipe.title).toBe("Grandma's borscht");
    expect(JSON.stringify(found?.recipe)).not.toContain('borscht.jpg');
  });

  it('answers null when there is no recipe', () => {
    expect(recipePageFromHtml(fixture('no-recipe.html'), 'https://x.example/')).toBeNull();
  });
});

describe('recipeImageUrl', () => {
  const PAGE = 'https://blog.example/recipes/borscht';

  it('reads a URL, an ImageObject, or a list of either', () => {
    expect(recipeImageUrl('https://cdn.example/a.jpg', PAGE)).toBe('https://cdn.example/a.jpg');
    expect(recipeImageUrl({ '@type': 'ImageObject', url: 'https://cdn.example/b.jpg' }, PAGE)).toBe(
      'https://cdn.example/b.jpg'
    );
    expect(recipeImageUrl({ contentUrl: 'https://cdn.example/c.jpg' }, PAGE)).toBe(
      'https://cdn.example/c.jpg'
    );
    expect(recipeImageUrl(['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg'], PAGE)).toBe(
      'https://cdn.example/1.jpg'
    );
  });

  it('takes the largest listed by its stated size, else the first', () => {
    expect(
      recipeImageUrl(
        [
          { url: 'https://cdn.example/s.jpg', width: 300, height: 200 },
          { url: 'https://cdn.example/l.jpg', width: '1200', height: { value: 800 } },
          { url: 'https://cdn.example/m.jpg', width: 800, height: 600 },
        ],
        PAGE
      )
    ).toBe('https://cdn.example/l.jpg');
    expect(
      recipeImageUrl(
        ['https://cdn.example/first.jpg', { url: 'https://cdn.example/sized.jpg', width: 10 }],
        PAGE
      )
    ).toBe('https://cdn.example/first.jpg');
  });

  it('follows an @id reference to an ImageObject elsewhere in the graph', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@graph': [
        { '@type': 'Recipe', name: 'Plov', image: { '@id': 'https://site.example/#primaryimage' } },
        {
          '@type': 'ImageObject',
          '@id': 'https://site.example/#primaryimage',
          url: 'https://site.example/plov.jpg',
        },
      ],
    })}</script>`;
    expect(recipePageFromHtml(html, 'https://site.example/plov')?.imageUrl).toBe(
      'https://site.example/plov.jpg'
    );
  });

  it('reads an entity-encoded address the same as a string or an ImageObject', () => {
    const encoded = 'https://cdn.example/x.jpg?w=1200&amp;h=800';
    expect(recipeImageUrl(encoded, PAGE)).toBe('https://cdn.example/x.jpg?w=1200&h=800');
    expect(recipeImageUrl({ url: encoded }, PAGE)).toBe('https://cdn.example/x.jpg?w=1200&h=800');
  });

  it('resolves a relative address against the page', () => {
    expect(recipeImageUrl('/img/borscht.jpg', PAGE)).toBe('https://blog.example/img/borscht.jpg');
  });

  it('skips addresses that aren’t https, and answers null when none is left', () => {
    expect(
      recipeImageUrl(
        ['http://cdn.example/a.jpg', 'data:image/png;base64,AAAA', 'https://cdn.example/ok.jpg'],
        PAGE
      )
    ).toBe('https://cdn.example/ok.jpg');
    expect(recipeImageUrl('javascript:alert(1)', PAGE)).toBeNull();
    expect(recipeImageUrl(undefined, PAGE)).toBeNull();
    expect(recipeImageUrl([], PAGE)).toBeNull();
    expect(recipeImageUrl({ width: 10 }, PAGE)).toBeNull();
    expect(recipeImageUrl(42, PAGE)).toBeNull();
  });
});

describe('fitToLimits', () => {
  const base = recipeFromHtml(fixture('graph.html'), 'https://blog.example/b', ids())!;

  it('leaves a recipe that fits alone', () => {
    expect(fitToLimits(base)).toEqual({ recipe: base, shortened: false });
  });

  it('shortens what would fail the recipe validator, and says so', () => {
    const long = {
      ...base,
      title: 'T'.repeat(300),
      description: 'D'.repeat(900),
      ingredients: [
        { kind: 'section' as const, id: 's', title: 'S'.repeat(100) },
        ...Array.from({ length: 150 }, (_, i) => ({
          kind: 'item' as const,
          id: `i${i}`,
          quantity: '1'.repeat(30),
          unit: 'u'.repeat(40),
          name: 'n'.repeat(300),
          note: 'o'.repeat(300),
        })),
      ],
      steps: [
        { kind: 'section' as const, id: 'ss', title: 'S'.repeat(100) },
        ...Array.from({ length: 100 }, (_, i) => ({
          kind: 'step' as const,
          id: `t${i}`,
          text: 'x'.repeat(3000),
        })),
      ],
      sourceUrl: `https://x.example/${'p'.repeat(2100)}`,
    };
    const { recipe, shortened } = fitToLimits(long);
    expect(shortened).toBe(true);
    expect(recipe.title).toHaveLength(120);
    expect(recipe.title.endsWith('…')).toBe(true);
    expect(recipe.ingredients).toHaveLength(120);
    expect(recipe.steps).toHaveLength(80);
    expect(recipe.sourceUrl).toBe('');
    expect(recipeInputSchema.safeParse(recipe).success).toBe(true);
  });
});

describe('pieces', () => {
  it('parses ISO 8601 durations', () => {
    expect(durationMinutes('PT1H30M')).toBe(90);
    expect(durationMinutes('pt45m')).toBe(45);
    expect(durationMinutes('P1DT2H')).toBe(1560);
    expect(durationMinutes('PT90S')).toBe(2);
    expect(durationMinutes('P')).toBeNull();
    expect(durationMinutes('PT')).toBeNull();
    expect(durationMinutes('1 hour')).toBeNull();
    expect(durationMinutes(30)).toBeNull();
  });

  it('cleans text: entities (double-encoded too), tags, line breaks', () => {
    expect(cleanText('Salt &amp;amp; pepper')).toBe('Salt & pepper');
    expect(cleanText('Line one<br/>Line two')).toBe('Line one\nLine two');
    expect(cleanText('&#x2013; &#8212; &nbsp;x &unknown;')).toBe('– — x &unknown;');
    expect(cleanText('&lt;script&gt;alert(1)&lt;/script&gt;Soup')).toBe('alert(1)Soup');
  });

  // regression: entities were decoded before tags were stripped, so "&lt; 70°C … &gt;"
  // became a fake tag and the words between were lost.
  it('keeps comparison signs and the words around them', () => {
    expect(cleanText('Cook until it reads &lt; 70°C, then rest &gt; 5 min')).toBe(
      'Cook until it reads < 70°C, then rest > 5 min'
    );
    expect(cleanText('Bake 3<4 min, flip <b>once</b>')).toBe('Bake 3<4 min, flip once');
  });

  it('reads ingredients given as objects', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe',
      name: 'Tea',
      recipeIngredient: [
        { '@type': 'HowToSupply', name: '1 tea bag' },
        { text: '200 ml water' },
        7,
      ],
    })}</script>`;
    expect(recipeFromHtml(html, 'https://x.example/', ids())?.ingredients).toEqual([
      { kind: 'item', id: 'id1', quantity: '1', unit: null, name: 'tea bag', note: null },
      { kind: 'item', id: 'id2', quantity: '200', unit: 'ml', name: 'water', note: null },
    ]);
  });

  // regression: one lazy regex per block rescanned the page for every unclosed
  // <script> opener, quadratic on a hostile 3 MB page.
  it('scans a page of unclosed script openers in linear time', () => {
    const hostile = '<script type="application/ld+json">x'.repeat(80_000);
    const started = performance.now();
    expect(jsonLdBlocks(hostile)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('reads at most 50 blocks', () => {
    const html = '<script type="application/ld+json">{}</script>'.repeat(60);
    expect(jsonLdBlocks(html)).toHaveLength(50);
  });

  it('skips scripts that aren’t JSON-LD', () => {
    const html = '<script>var a = 1;</script><SCRIPT TYPE="application/ld+json">{"b":2}</SCRIPT>';
    expect(jsonLdBlocks(html)).toEqual([{ b: 2 }]);
  });

  it('skips broken blocks and keeps looking', () => {
    const html =
      '<script type="application/ld+json">{oops</script><script type="application/ld+json">{"a":1}</script>';
    expect(jsonLdBlocks(html)).toEqual([{ a: 1 }]);
  });

  it('stops at a sane depth', () => {
    let node: unknown = { '@type': 'Recipe', name: 'Deep' };
    for (let i = 0; i < 20; i++) node = { '@graph': [node] };
    expect(findRecipeNode(node as never)).toBeNull();
  });
});
