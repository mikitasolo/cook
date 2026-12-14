import { parseIngredientLine } from './parseIngredients';
import type { IngredientLine } from './types';

type Item = Extract<IngredientLine, { kind: 'item' }>;
export type IngredientParts = Pick<Item, 'quantity' | 'unit' | 'name' | 'note'>;

/** An ingredient written out the way a person would type it: "2 tbsp sugar, sifted". */
export function composeIngredient(line: IngredientParts): string {
  const quantity = line.quantity?.trim();
  const unit = line.unit?.trim();
  const name = line.name?.trim();
  // A unit without a number ("Соль, щепотка") reads back only after the name.
  const head =
    !quantity && unit && name
      ? `${name}, ${unit}`
      : [quantity, unit, name].filter(Boolean).join(' ');
  const note = line.note?.trim();
  return note ? `${head}, ${note}` : head;
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

function fromParsed(p: ReturnType<typeof parseIngredientLine>): IngredientParts {
  return { quantity: p.quantity ?? '', unit: p.unit ?? '', name: p.name, note: p.note ?? '' };
}

/**
 * The parts for a line of text the person is editing. Normally the line is
 * parsed afresh, but a stored name can hold a comma ("salt, pepper"), which a
 * fresh parse would cut into name and note. While the text still holds that
 * name, with at most an amount before it and a ", note" after it, the name is
 * kept whole; anything else is parsed as typed. Nothing is ever dropped.
 */
export function editIngredientLine(text: string, previous: IngredientParts): IngredientParts {
  const line = norm(text);
  const name = norm(previous.name);
  if (name.includes(',')) {
    const at = line.indexOf(name);
    if (at !== -1) {
      const before = line.slice(0, at).trim();
      const after = line.slice(at + name.length).trim();
      let amount: IngredientParts | null = null;
      if (!before) amount = { quantity: '', unit: '', name, note: '' };
      else {
        // "2 tbsp" in front: read it by giving it a plain name to attach to.
        const p = parseIngredientLine(`${before} x`);
        if (p.name === 'x' && !p.note && (p.quantity || p.unit)) {
          amount = { quantity: p.quantity ?? '', unit: p.unit ?? '', name, note: '' };
        }
      }
      if (amount && (after === '' || after.startsWith(','))) {
        return { ...amount, note: after.replace(/^,\s*/, '') };
      }
    }
  }
  return fromParsed(parseIngredientLine(line));
}
