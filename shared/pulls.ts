/**
 * What comes out of a booster pack. The Pokémon Company doesn't publish English pull rates, so the
 * odds here are what people measured by opening packs and counting: each set says whose count it is
 * and how many packs it covers. A set nobody has counted yet is not offered.
 *
 * A Scarlet & Violet or Mega Evolution pack has ten cards: four commons, three uncommons, two
 * "reverse" slots and a rare slot.
 *  - first reverse slot: a reverse holo of a common, uncommon or rare; sometimes an ACE SPEC
 *    (Paldean Fates: a shiny rare).
 *  - second reverse slot: another reverse holo, or an illustration rare, special illustration rare
 *    or gold hyper rare (Paldean Fates: a shiny ultra rare too).
 *  - rare slot: a holo rare, or a double rare or ultra rare.
 * So a pack can hold two hits, one from each of the last two slots, as real ones can.
 */

export type Kind = 'c' | 'u' | 'r' | 'dr' | 'ur' | 'ir' | 'sir' | 'hr' | 'ace' | 'shiny' | 'shinyUr' | 'fut' | 'rgb' | 'classic' | 'pika';

/** The card database's names for each kind of card. */
export const RARITIES: Record<Kind, string[]> = {
  c: ['Common'],
  u: ['Uncommon'],
  r: ['Rare'],
  dr: ['Double rare'],
  ur: ['Ultra Rare'],
  ir: ['Illustration rare'],
  sir: ['Special illustration rare'],
  hr: ['Hyper rare', 'Mega Hyper Rare'],
  ace: ['ACE SPEC Rare'],
  shiny: ['Shiny rare'],
  shinyUr: ['Shiny Ultra Rare'],
  fut: ['Futuristic Rare'],
  rgb: ['RGB Rare'],
  // Classic cards are a set of their own (see `classicSet`), not a rarity.
  classic: [],
  pika: ['Pikachu Rare'],
};

export const KIND_NAME: Record<Kind, string> = {
  c: 'Common',
  u: 'Uncommon',
  r: 'Rare',
  dr: 'Double rare',
  ur: 'Ultra rare',
  ir: 'Illustration rare',
  sir: 'Special illustration rare',
  hr: 'Hyper rare (gold)',
  ace: 'ACE SPEC',
  shiny: 'Shiny rare',
  shinyUr: 'Shiny ultra rare',
  fut: 'Futuristic rare',
  rgb: 'RGB rare (Mew)',
  classic: 'Classic Collection',
  pika: 'Pikachu',
};

/** Best first: how the hits are ordered and which one a pack is remembered for. */
export const HIT_ORDER: Kind[] = ['rgb', 'hr', 'fut', 'sir', 'shinyUr', 'classic', 'ur', 'ir', 'ace', 'dr', 'shiny'];
export const isHit = (k: Kind) => HIT_ORDER.includes(k);

export interface Odds {
  /** Chance per pack of each kind of hit. */
  p: Partial<Record<Exclude<Kind, 'c' | 'u' | 'r' | 'pika'>, number>>;
  /** How the pack is made up: the usual ten cards, or the 30th Celebration's five. */
  layout?: 'ten' | 'five';
  /** A second set whose cards can turn up (the 30th's Classic Collection). */
  classicSet?: string;
  /** measured: counted for this very set. matched: a large count found this set the same as the one measured. typical: no count for this set, so its era's usual figures. */
  basis: 'measured' | 'matched' | 'typical';
  packs: number | null;
  source: string;
  url: string;
  note?: string;
}

const digitaltq = (slug: string) => `https://www.digitaltq.com/${slug}-pull-rates-pokemon-tcg`;
const pitchBlack: Pick<Odds, 'p' | 'source' | 'url'> = {
  p: { dr: 0.2, ur: 0.0833, ir: 0.1111, sir: 0.0125, hr: 0.000925 },
  source: "TCGplayer's Pitch Black study, as reported by NerdSnack",
  url: 'https://nerdsnack.com/pokemon-delta-reign-pull-rates/',
};
const lateSv: Odds = {
  p: { dr: 1 / 6, ur: 1 / 15, ir: 1 / 13, sir: 1 / 87, hr: 1 / 189, ace: 1 / 20 },
  basis: 'typical',
  packs: null,
  source: 'TCGplayer figures for Surging Sparks and Temporal Forces',
  url: 'https://www.pokebeach.com/?p=284568',
  note: "Nobody's count for this set was found, so these are the usual figures for the later Scarlet & Violet sets.",
};

export const ODDS: Record<string, Odds> = {
  sv01: { p: { dr: 0.1354, ur: 0.0648, ir: 0.0752, sir: 0.0301, hr: 0.0185 }, basis: 'measured', packs: 1728, source: 'Card Shop Live', url: 'https://cardshoplive.com/pages/hit-rates-for-pokemon-tcg-scarlet-and-violet' },
  sv02: { p: { dr: 0.1435, ur: 0.075, ir: 0.0766, sir: 0.0287, hr: 0.0239 }, basis: 'measured', packs: 627, source: 'DigitalTQ', url: digitaltq('paldea-evolved') },
  sv03: { p: { dr: 0.142, ur: 0.06, ir: 0.084, sir: 0.036, hr: 0.02 }, basis: 'measured', packs: 500, source: 'DigitalTQ', url: digitaltq('obsidian-flames') },
  'sv03.5': { p: { dr: 0.1329, ur: 0.06, ir: 0.0771, sir: 0.0357, hr: 0.0286 }, basis: 'measured', packs: 700, source: 'DigitalTQ', url: digitaltq('pokemon-151') },
  sv04: { p: { dr: 0.1526, ur: 0.0754, ir: 0.0842, sir: 0.0193, hr: 0.0123 }, basis: 'measured', packs: 570, source: 'DigitalTQ', url: digitaltq('paradox-rift') },
  'sv04.5': { p: { dr: 0.1325, ur: 0.0728, ir: 0.0858, sir: 0.0149, hr: 0.0075, shiny: 0.2425, shinyUr: 0.0933 }, basis: 'measured', packs: 536, source: 'DigitalTQ', url: digitaltq('paldean-fates') },
  sv05: {
    p: { dr: 0.1795, ur: 0.0781, ir: 0.0825, sir: 0.0159, hr: 0.0072, ace: 1 / 20 },
    basis: 'measured',
    packs: 691,
    source: 'DigitalTQ',
    url: 'https://digitaltq.com/temporal-forces-pull-rates-pokemon-tcg',
    note: 'The count gives no ACE SPEC rate; 1 in 20 is the figure reported for Prismatic Evolutions.',
  },
  sv06: lateSv,
  sv07: lateSv,
  sv08: { ...lateSv, note: 'Special illustration and hyper rare odds are the ones reported for this set (1 in 87 and 1 in 189); the rest are the usual figures for the later Scarlet & Violet sets.' },
  sv09: lateSv,
  sv10: lateSv,
  'sv08.5': {
    p: { dr: 0.2128, ur: 0.0769, sir: 0.0222, hr: 0.01, ace: 0.05 },
    basis: 'measured',
    packs: 1200,
    source: "TCGplayer's 1,200-pack opening, as reported by Pokémon Price Tracker",
    url: 'https://www.pokemonpricetracker.com/blog/posts/prismatic-evolutions-price-guide-pull-rates-2026',
    note: 'The Poké Ball and Master Ball patterned cards are not counted separately here.',
  },
  me01: { p: { dr: 0.2, ur: 0.0833, ir: 0.1111, sir: 0.0099, hr: 0.000794 }, basis: 'measured', packs: 5000, source: 'TCGplayer, as reported by Pokémon Price Tracker', url: 'https://www.pokemonpricetracker.com/blog/posts/mega-evolution-set-pull-rates-ev-guide-2026' },
  me02: { ...pitchBlack, basis: 'matched', packs: 4000, note: 'TCGplayer found this set matched Pitch Black, which is the one counted.' },
  me03: { ...pitchBlack, basis: 'matched', packs: 4000, note: 'TCGplayer found this set matched Pitch Black, which is the one counted.' },
  me04: { ...pitchBlack, basis: 'matched', packs: 4000, note: 'TCGplayer found this set matched Pitch Black, which is the one counted.' },
  me05: { ...pitchBlack, basis: 'measured', packs: 4000 },
  '30th': {
    p: { dr: 0.2762, ir: 0.2, sir: 0.0524, fut: 0.0095, classic: 0.1048, rgb: 1 / 4063 },
    layout: 'five',
    classicSet: '30th-c',
    basis: 'measured',
    packs: 420,
    source: 'DigitalTQ',
    url: 'https://www.digitaltq.com/pokemon-tcg-30th-celebration-pull-rates',
    note: 'A five-card pack: two ordinary cards, a third that can be an illustration rare or better (or a Classic Collection card), a holo rare or double rare, and always one of the 30 Pikachu. The count gives the chance of each per pack; which slot the Classic card comes in is our guess. The three red, green and blue Mew are far rarer than anything counted: about 1 in 4,063 packs for any of them is one community tally with a single hit in it (TCGplayer found none in over 3,000 packs), and published guesses run from 1 in 700 to 1 in 23,000.',
  },
  me06: { ...pitchBlack, basis: 'typical', packs: null, note: 'No large count of Delta Reign exists yet; these are the Pitch Black figures, which the earlier Mega Evolution sets all matched.' },
};

export interface Pull<T> {
  card: T;
  kind: Kind;
  /** A reverse holo printing of a common, uncommon or rare. */
  reverse: boolean;
}

export type Pools<T> = Record<Kind, T[]>;

/** Opens one pack. `rand` gives numbers from 0 up to 1 (Math.random, or a fixed one in tests). */
export function openPack<T>(pools: Pools<T>, odds: Odds, rand: () => number = Math.random): Pull<T>[] {
  const taken = new Set<T>();
  const one = (kind: Kind, reverse = false): Pull<T> => {
    const pool = pools[kind];
    let card = pool[Math.floor(rand() * pool.length)]!;
    // No card twice in one pack, where the pool allows it.
    for (let tries = 0; taken.has(card) && tries < 20; tries++) card = pool[Math.floor(rand() * pool.length)]!;
    taken.add(card);
    return { card, kind, reverse };
  };
  /** One slot: each hit in `kinds` at its odds (if the set has such cards), otherwise `rest`. */
  const slot = (kinds: Exclude<Kind, 'c' | 'u' | 'r' | 'pika'>[], rest: () => Pull<T>): Pull<T> => {
    let roll = rand();
    for (const k of kinds) {
      const p = pools[k].length ? (odds.p[k] ?? 0) : 0;
      if (roll < p) return one(k);
      roll -= p;
    }
    return rest();
  };
  const reverseHolo = () => {
    const sizes = (['c', 'u', 'r'] as const).map((k) => pools[k].length);
    let roll = rand() * (sizes[0]! + sizes[1]! + sizes[2]!);
    const kind = roll < sizes[0]! ? 'c' : (roll -= sizes[0]!) < sizes[1]! ? 'u' : 'r';
    return one(kind, true);
  };
  const pack: Pull<T>[] = [];
  if (odds.layout === 'five') {
    // The 30th Celebration: its commons and uncommons are one pool, and there are no reverse holos.
    const plain = () => one(pools.u.length && rand() < pools.u.length / (pools.c.length + pools.u.length) ? 'u' : 'c');
    pack.push(plain(), plain());
    pack.push(slot(['rgb', 'fut', 'sir', 'classic', 'ir'], plain));
    pack.push(slot(['dr'], () => one('r')));
    pack.push(one('pika'));
    return pack;
  }
  for (let i = 0; i < 4; i++) pack.push(one('c'));
  for (let i = 0; i < 3; i++) pack.push(one('u'));
  pack.push(slot(['ace', 'shiny'], reverseHolo));
  pack.push(slot(['hr', 'sir', 'shinyUr', 'ir'], reverseHolo));
  pack.push(slot(['ur', 'dr'], () => one('r')));
  return pack;
}
