import names from './species.json' with { type: 'json' };

/** Curly and straight apostrophes are both on the cards ("Farfetch’d", "Farfetch'd"); same length, so places in the text still hold. */
const plain = (s: string) => s.replace(/’/g, "'").toLowerCase();

/** Every Pokémon's name by its first three letters, longest first ("Porygon2" before "Porygon"). */
const byStart = new Map<string, string[]>();
for (const name of [...(names as string[]), 'Nidoran ♀', 'Nidoran ♂'].map(plain).sort((a, b) => b.length - a.length)) {
  const start = name.slice(0, 3);
  byStart.set(start, [...(byStart.get(start) ?? []), name]);
}
const LETTER = /[\p{L}\d]/u;

/** A card's name in pieces, each saying whether it is a Pokémon's own name: "Mega Darkrai ex" is "Mega ", "Darkrai" (a Pokémon), " ex". */
export function namePieces(card: string): { text: string; pokemon: boolean }[] {
  const low = plain(card);
  const out: { text: string; pokemon: boolean }[] = [];
  let from = 0;
  for (let i = 0; i < low.length; i++) {
    if (i > 0 && LETTER.test(low[i - 1]!)) continue;
    const found = byStart.get(low.slice(i, i + 3))?.find((n) => low.startsWith(n, i) && !LETTER.test(low[i + n.length] ?? ''));
    if (!found) continue;
    if (i > from) out.push({ text: card.slice(from, i), pokemon: false });
    out.push({ text: card.slice(i, i + found.length), pokemon: true });
    from = i + found.length;
    i = from - 1;
  }
  if (from < card.length) out.push({ text: card.slice(from), pokemon: false });
  return out;
}

/** The ways a searched name is spelled on the cards: either apostrophe, and Nidoran with or without a space. */
export function spellings(name: string): string[] {
  const all = new Set([name]);
  if (/['’]/.test(name)) all.add(name.replace(/['’]/g, "'")).add(name.replace(/['’]/g, '’'));
  const sign = /nidoran ?([♀♂])/i;
  if (sign.test(name)) all.add(name.replace(sign, 'Nidoran$1')).add(name.replace(sign, 'Nidoran $1'));
  return [...all];
}

/** Whether a card's name holds the searched name as whole words: "Mew" is in "Mew ex", not in "Mewtwo". */
export function holdsWhole(card: string, name: string): boolean {
  const tidy = (s: string) => plain(s).replace(/ (?=[♀♂])/g, '');
  const text = tidy(card);
  const want = tidy(name).trim();
  for (let i = text.indexOf(want); want && i >= 0; i = text.indexOf(want, i + 1)) if (!LETTER.test(text[i - 1] ?? '') && !LETTER.test(text[i + want.length] ?? '')) return true;
  return false;
}
