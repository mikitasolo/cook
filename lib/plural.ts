const IRREGULAR: Record<string, string> = {};

/** "1 recipe", "2 recipes": the count with a noun that agrees with it. */
export function plural(count: number, noun: string, pluralNoun?: string): string {
  const many = pluralNoun ?? IRREGULAR[noun] ?? `${noun}s`;
  return `${count} ${count === 1 ? noun : many}`;
}
