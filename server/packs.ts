/**
 * Opening pretend booster packs. The odds and the pack's make-up are in shared/pulls.ts; this file
 * gathers each set's cards by rarity from the card database (kept for half a day) and prices the
 * hits at today's TCGplayer market price.
 */
import { HIT_ORDER, isHit, ODDS, openPack, RARITIES, type Kind, type Pools } from '../shared/pulls.ts';
import type { PackSet } from '../shared/types.ts';
import { historyOf } from './history.ts';
import { allSeries, cardsOfRarity, fetchCard, knownGroups, wholeSet, withPictures, type Hit } from './sources.ts';

const pools = new Map<string, { at: number; pools: Pools<Hit> }>();
async function poolsOf(setId: string): Promise<Pools<Hit>> {
  const kept = pools.get(setId);
  if (kept && Date.now() - kept.at < 12 * 3600_000) return kept.pools;
  const kinds = Object.keys(RARITIES) as Kind[];
  const lists = await Promise.all(kinds.map(async (k) => (await Promise.all(RARITIES[k].map((r) => cardsOfRarity(setId, r)))).flat()));
  const made = Object.fromEntries(kinds.map((k, i) => [k, lists[i]!])) as Pools<Hit>;
  const odds = ODDS[setId]!;
  if (odds.classicSet) made.classic = await wholeSet(odds.classicSet);
  if (!made.c.length || !made.r.length || (odds.layout === 'five' ? !made.pika.length : !made.u.length)) throw new Error("that set's cards couldn't be read");
  made.pika = await withPictures(made.pika);
  // Fill in pictures for the hits once, so pulled cards never come without one.
  for (const k of HIT_ORDER) made[k] = await withPictures(made[k]);
  pools.set(setId, { at: Date.now(), pools: made });
  return made;
}

/** Whether packs of this set can be opened. A name every object has ("constructor") is not a set. */
export const knownPackSet = (setId: unknown): setId is string => typeof setId === 'string' && Object.hasOwn(ODDS, setId);

/** The sets that can be opened: the ones somebody has counted pull rates for. Newest first. */
export async function packSets(): Promise<PackSet[]> {
  const { series } = await allSeries();
  return series.flatMap((s) => s.sets).filter((s) => ODDS[s.id]).map((s) => ({ ...s, odds: ODDS[s.id]! }));
}

/** Each set's group on TCGplayer, where its sealed packs and boxes are listed. */
const GROUPS: Record<string, number> = {
  sv01: 22873, sv02: 23120, sv03: 23228, 'sv03.5': 23237, sv04: 23286, 'sv04.5': 23353, sv05: 23381, sv06: 23473, sv07: 23537, sv08: 23651,
  'sv08.5': 23821, sv09: 24073, sv10: 24269, me01: 24380, me02: 24448, me03: 24587, me04: 24655, me05: 24688, me06: 24831, '30th': 24722,
};
// The card pages use the same table when TCGdex doesn't know a card's listing (sources.ts).
for (const [set, group] of Object.entries(GROUPS)) knownGroups.set(set, group);
/** What a pack goes for when nobody is selling one to compare with. */
const LIST_PRICE = 4.49;

export interface PackPrice {
  /** What one sealed booster pack sells for on TCGplayer today, or the list price if none is on sale. */
  pack: number;
  /** A sealed booster box, when the set has one. */
  box: number | null;
  basis: 'market' | 'list';
}
const packPrices = new Map<string, { at: number; price: PackPrice }>();
const csv = async <T>(path: string) => {
  const res = await fetch(`https://tcgcsv.com/tcgplayer/3/${path}`, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'card-wishlist/0.1 (personal wish list)' } });
  if (!res.ok) throw new Error(`${res.status} from tcgcsv`);
  return ((await res.json()) as { results: T[] }).results;
};

/** What a sealed pack and a sealed box of this set sell for today. Kept for half a day. */
export async function packPrice(setId: string): Promise<PackPrice> {
  const kept = packPrices.get(setId);
  if (kept && Date.now() - kept.at < 12 * 3600_000) return kept.price;
  let price: PackPrice = { pack: LIST_PRICE, box: null, basis: 'list' };
  const group = Object.hasOwn(GROUPS, setId) ? GROUPS[setId] : undefined;
  try {
    if (group) {
      const [products, listed] = await Promise.all([csv<{ productId: number; name: string }>(`${group}/products`), csv<{ productId: number; marketPrice: number | null }>(`${group}/prices`)]);
      const market = new Map(listed.map((p) => [p.productId, p.marketPrice]));
      // The plain single pack and the plain box: the shortest names ending that way, not sleeved, bundled or a code card.
      const find = (ending: string) =>
        products
          .filter((p) => p.name.endsWith(ending) && !/Code Card|Sleeved|Half|Case|Bundle|Blister/i.test(p.name) && market.get(p.productId) != null)
          .sort((a, b) => a.name.length - b.name.length)[0];
      const pack = find(' Booster Pack');
      const box = find(' Booster Box');
      if (pack) price = { pack: market.get(pack.productId)!, box: box ? market.get(box.productId)! : null, basis: 'market' };
    }
  } catch {
    if (kept) return kept.price;
  }
  packPrices.set(setId, { at: Date.now(), price });
  return price;
}

const prices = new Map<string, { at: number; price: number | null }>();
async function priceOf(id: string): Promise<number | null> {
  const kept = prices.get(id);
  if (kept && Date.now() - kept.at < 3 * 3600_000) return kept.price;
  let price: number | null = null;
  try {
    const v = (await fetchCard(id)).variants[0];
    price = v?.market ?? null;
    // No live price but a TCGplayer id: the last price in the kept archive will do.
    if (price == null && v?.productId != null) price = (await historyOf(v.productId, v.variant)).at(-1)?.p ?? null;
  } catch {
    /* no price this time */
  }
  prices.set(id, { at: Date.now(), price });
  return price;
}

export async function openPacks(setId: string, count: number) {
  const odds = knownPackSet(setId) ? ODDS[setId] : undefined;
  if (!odds) throw new Error('no pull rates are known for that set');
  const cards = await poolsOf(setId);
  const packs = Array.from({ length: count }, () => openPack(cards, odds));
  const hits = [...new Set(packs.flat().filter((p) => isHit(p.kind)).map((p) => p.card.id))];
  await Promise.all(hits.map(priceOf));
  return packs.map((pack) => pack.map((p) => ({ ...p.card, kind: p.kind, reverse: p.reverse, price: isHit(p.kind) ? (prices.get(p.card.id)?.price ?? null) : null })));
}
