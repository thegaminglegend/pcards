/**
 * Where the cards come from: TCGdex (free, no key) for names, sets, pictures, today's TCGplayer
 * prices and each card's TCGplayer product id. Price history comes from history.ts.
 */
const API = 'https://api.tcgdex.net/v2/en';

/** Answers from TCGdex are kept for ten minutes: flipping a filter back, or opening the same set twice, is then instant. */
const kept = new Map<string, { at: number; body: unknown }>();
async function getJson<T>(url: string): Promise<T> {
  const hit = kept.get(url);
  if (hit && Date.now() - hit.at < 600_000) return hit.body as T;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'card-wishlist (personal)' } });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  const body = (await res.json()) as T;
  if (kept.size > 600) kept.clear();
  kept.set(url, { at: Date.now(), body });
  return body;
}

export { variantKey } from './variant.ts';
export const variantLabel = (s: string) =>
  s
    .replace(/[-_]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export interface VariantPrice {
  variant: string;
  productId: number | null;
  market: number | null;
  low: number | null;
}

export interface SourceCard {
  id: string;
  name: string;
  setId: string;
  setName: string;
  number: string;
  rarity: string;
  /** Who drew it, as printed on the card; empty when the card database doesn't say. */
  artist: string;
  image: string;
  variants: VariantPrice[];
  updated: string | null;
}

interface DexPrice {
  productId?: number;
  lowPrice?: number | null;
  midPrice?: number | null;
  marketPrice?: number | null;
}
interface DexCard {
  id: string;
  name: string;
  localId: string;
  rarity?: string;
  illustrator?: string;
  image?: string;
  set: { id: string; name: string; cardCount?: { official?: number } };
  pricing?: { tcgplayer?: Record<string, unknown> | null } | null;
  variants_detailed?: { type?: string; thirdParty?: { tcgplayer?: number } }[];
}

/** TCGplayer's own product picture, for cards TCGdex has no scan of. */
export const shopPicture = (productId: number) => `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_in_1000x1000.jpg`;

/**
 * TCGplayer's catalogue by way of tcgcsv, for a card TCGdex has no listing for: the set's group is
 * found by its name (or from `knownGroups`, which packs.ts fills), and the card by its number and
 * name within it. Each group is read at most twice a day. Nothing found is an empty list, never an error.
 */
export const knownGroups = new Map<string, number>();
const TCGCSV = 'https://tcgcsv.com/tcgplayer/3';
const csvJson = async <T>(path: string) => {
  const res = await fetch(`${TCGCSV}/${path}`, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'card-wishlist/0.1 (personal wish list)' } });
  if (!res.ok) throw new Error(`${res.status} from tcgcsv`);
  return ((await res.json()) as { results: T[] }).results;
};
interface ShopProduct {
  productId: number;
  name: string;
  extendedData?: { name: string; value: string }[];
}
interface ShopPrice {
  productId: number;
  subTypeName: string;
  marketPrice: number | null;
  midPrice: number | null;
  lowPrice: number | null;
}
const plain = (s: string) => s.toLowerCase().replace(/^[a-z]{1,4}\d*:\s*/, '').replace(/[^a-z0-9]/g, '');
let groupNames: { at: number; byName: Map<string, number> } | null = null;
const groupShelves = new Map<number, { at: number; products: ShopProduct[]; prices: ShopPrice[] }>();
const HALF_DAY = 12 * 3600_000;
async function groupOf(setId: string, setName: string): Promise<number | undefined> {
  if (!groupNames || Date.now() - groupNames.at > HALF_DAY) {
    const groups = await csvJson<{ groupId: number; name: string }>('groups');
    groupNames = { at: Date.now(), byName: new Map(groups.map((g) => [plain(g.name), g.groupId])) };
  }
  return knownGroups.get(setId) ?? groupNames.byName.get(plain(setName));
}
async function shelfOf(group: number) {
  let shelf = groupShelves.get(group);
  if (!shelf || Date.now() - shelf.at > HALF_DAY) {
    const [products, prices] = await Promise.all([csvJson<ShopProduct>(`${group}/products`), csvJson<ShopPrice>(`${group}/prices`)]);
    shelf = { at: Date.now(), products, prices };
    groupShelves.set(group, shelf);
  }
  return shelf;
}
/** `official` is how many cards the set counts itself as having: the "111" of "55a/111". */
export async function shopListing(setId: string, setName: string, number: string, name: string, official?: number): Promise<VariantPrice[]> {
  try {
    // "151/128" for the card numbered 151: the part before the slash, leading zeros aside. The name must agree too.
    const same = (a: string) => a.replace(/^0+/, '').toLowerCase();
    const numberOf = (p: ShopProduct) => p.extendedData?.find((e) => e.name === 'Number')?.value;
    const named = (p: ShopProduct) => plain(p.name).startsWith(plain(name));
    let found: ShopProduct[] = [];
    let shelf: Awaited<ReturnType<typeof shelfOf>> | undefined;
    const group = await groupOf(setId, setName);
    if (group) {
      shelf = await shelfOf(group);
      found = shelf.products.filter((p) => {
        const n = numberOf(p);
        return n != null && same(n.split('/')[0]!) === same(number) && named(p);
      });
    }
    // An alternate-art printing, numbered with a letter ("55a"), is listed apart from its set, with the
    // other alternate arts: there the whole number, "55a/111", has to agree as well as the name.
    if (found.length === 0 && /[a-z]$/i.test(number) && official) {
      const alt = groupNames?.byName.get(plain('Alternate Art Promos'));
      if (alt) {
        shelf = await shelfOf(alt);
        found = shelf.products.filter((p) => {
          const [n, of] = (numberOf(p) ?? '').split('/');
          return n != null && of != null && same(n) === same(number) && Number(of) === official && named(p);
        });
      }
    }
    // Two listings that differ only by printing ("(Holofoil)", "(Non-Holo)") can't be told apart here: leave it.
    if (found.length !== 1 || !shelf) return [];
    const id = found[0]!.productId;
    const listed = shelf.prices.filter((x) => x.productId === id);
    if (listed.length === 0) return [{ variant: 'Normal', productId: id, market: null, low: null }];
    return listed.map((x) => ({ variant: variantLabel(x.subTypeName), productId: id, market: x.marketPrice ?? x.midPrice ?? null, low: x.lowPrice ?? null }));
  } catch {
    return [];
  }
}

export async function fetchCard(id: string): Promise<SourceCard> {
  const c = await getJson<DexCard>(`${API}/cards/${encodeURIComponent(id)}`);
  const tp = c.pricing?.tcgplayer ?? {};
  const variants: VariantPrice[] = [];
  for (const [key, value] of Object.entries(tp)) {
    if (!value || typeof value !== 'object') continue;
    const v = value as DexPrice;
    variants.push({ variant: variantLabel(key), productId: v.productId ?? null, market: v.marketPrice ?? v.midPrice ?? null, low: v.lowPrice ?? null });
  }
  // Some cards have a TCGplayer id but no price from TCGdex; the id is enough for the picture, the link and the price archive.
  if (variants.length === 0) {
    const names: Record<string, string> = { holo: 'Holofoil', normal: 'Normal', reverse: 'Reverse Holofoil' };
    for (const v of c.variants_detailed ?? []) {
      if (v.thirdParty?.tcgplayer != null) variants.push({ variant: names[v.type ?? ''] ?? variantLabel(v.type ?? 'Normal'), productId: v.thirdParty.tcgplayer, market: null, low: null });
    }
  }
  // TCGdex doesn't know the listing at all (some cards of a new set): look it up in TCGplayer's own catalogue.
  if (variants.length === 0) variants.push(...(await shopListing(c.set.id, c.set.name, c.localId, c.name, c.set.cardCount?.official)));
  // Dearest printing first: it's nearly always the one people mean.
  variants.sort((a, b) => (b.market ?? 0) - (a.market ?? 0));
  return {
    id: c.id,
    name: c.name,
    setId: c.set.id,
    setName: c.set.name,
    number: c.localId,
    rarity: c.rarity ?? '',
    artist: artistName(c.illustrator ?? ''),
    image: c.image ?? (variants[0]?.productId != null ? shopPicture(variants[0].productId) : ''),
    variants,
    updated: typeof tp.updated === 'string' ? tp.updated : null,
  };
}

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './db.ts';
import nicknameList from '../shared/nicknames.json' with { type: 'json' };
import zhNames from '../shared/zh-names.json' with { type: 'json' };
import { holdsWhole, spellings } from '../shared/species.ts';
import type { CardSet, Series } from '../shared/types.ts';

interface DexSet {
  id: string;
  name: string;
  logo?: string;
  symbol?: string;
  cardCount: { total: number; official: number };
}

let catalog: { at: number; series: Series[]; order: Map<string, number>; names: Map<string, string> } | null = null;
/** Every series and its sets, newest first, with logos. Read once and kept for half a day. */
export async function allSeries() {
  if (catalog) {
    // Stale after six hours: hand out what we have and fetch a fresh copy behind it.
    if (Date.now() - catalog.at > 6 * 3600_000 && !refreshing) {
      refreshing = true;
      void loadSeries()
        .catch(() => {})
        .finally(() => (refreshing = false));
    }
    return catalog;
  }
  return loadSeries();
}
let refreshing = false;
async function loadSeries() {
  // TCG Pocket is the phone game: its cards don't exist on paper, so they're left out.
  const list = (await getJson<{ id: string; name: string }[]>(`${API}/series`)).filter((s) => s.id !== 'tcgp');
  const full = await Promise.all(list.map((s) => getJson<{ id: string; name: string; sets: DexSet[] }>(`${API}/series/${encodeURIComponent(s.id)}`)));
  const spare = await spareLogos();
  const series: Series[] = full
    .map((s) => ({
      id: s.id,
      name: s.name,
      sets: s.sets.map((x): CardSet => ({ id: x.id, name: x.name, logo: x.logo ? `${x.logo}.webp` : (spare.get(plainName(x.name)) ?? null), symbol: x.symbol ? `${x.symbol}.webp` : null, total: x.cardCount.total, official: x.cardCount.official })).reverse(),
    }))
    .reverse();
  const flat = series.flatMap((s) => s.sets).reverse();
  catalog = { at: Date.now(), series, order: new Map(flat.map((s, i) => [s.id, i])), names: new Map(flat.map((s) => [s.id, s.name])) };
  return catalog;
}

/** A set's name with only its letters and digits, so two databases' spellings of it meet. */
const plainName = (name: string) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
/** Names the second database spells differently. */
const LOGO_ALIASES: Record<string, string> = {
  '30th Celebration: Classic Collection': '30th Classic Collection',
  'Scarlet & Violet Black Star Promos': 'SVP Black Star Promos',
};
/**
 * TCGdex has no logo for about sixty sets (McDonald's collections, trainer galleries, the newest
 * sets). The Pokémon TCG API has most of them, so its logos fill the gaps, matched by name. If it
 * can't be reached the sets simply keep their text logo.
 */
async function spareLogos(): Promise<Map<string, string>> {
  const kept = join(DATA_DIR, 'spare-logos.json');
  try {
    const res = await fetch('https://api.pokemontcg.io/v2/sets?pageSize=250&select=name,images', { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    const body = (await res.json()) as { data: { name: string; images?: { logo?: string } }[] };
    const found = new Map<string, string>();
    for (const x of body.data) if (x.images?.logo) found.set(plainName(LOGO_ALIASES[x.name] ?? x.name), x.images.logo);
    if (found.size) writeFileSync(kept, JSON.stringify([...found]));
    return found;
  } catch (e) {
    // It is sometimes slow or refuses: the last good answer is kept on disk for those times.
    console.warn('spare logos:', e instanceof Error ? e.message : e);
    try {
      return new Map(JSON.parse(readFileSync(kept, 'utf8')) as [string, string][]);
    } catch {
      return new Map();
    }
  }
}

export interface Hit {
  id: string;
  name: string;
  number: string;
  setName: string;
  image: string | null;
}
type Brief = { id: string; name: string; localId: string; image?: string };
const setOf = (id: string) => id.slice(0, id.lastIndexOf('-'));

/** Search results don't say when a card has no scan; look those up (a whole set's worth at most) and use TCGplayer's picture. */
const pictures = new Map<string, string | null>();
export async function withPictures(hits: Hit[]): Promise<Hit[]> {
  const missing = hits.filter((h) => !h.image && !pictures.has(h.id)).slice(0, 80);
  await Promise.all(
    missing.map(async (h) => {
      try {
        pictures.set(h.id, (await fetchCard(h.id)).image || null);
      } catch {
        /* leave it without a picture this time */
      }
    }),
  );
  return hits.map((h) => (h.image ? h : { ...h, image: pictures.get(h.id) ?? null }));
}

/**
 * The rarities the owners mostly collect: illustration rares and the other high rarities above a plain holo.
 * Promos count too (owner, 26 Dec 2026): a full-art promo is filed only as "Promo", the card database has
 * nothing that tells it from a plain one, and leaving them all out hid cards he wanted (a full-art Greninja ex).
 */
const FANCY = 'illustration|secret|ultra|hyper|shiny|crown|full art|mega|amazing|radiant|black white|rgb|pikachu|promo';
const fancyPart = (on: boolean) => (on ? `&rarity=${encodeURIComponent(FANCY)}` : '');

/**
 * Nicknames and old names ("创世神" for Arceus): the built-in list, which everyone has, and a
 * collection's own from Settings (which win), handed in by whoever is searching. Keys are lower case.
 */
/** The nicknames that come with the site (shared/nicknames.json). */
export const builtIn = new Map(Object.entries(nicknameList as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
const NONE: ReadonlyMap<string, string> = new Map();

/** A Pokémon's English name from its English or official Chinese one, or null if it isn't a Pokémon. */
export function pokemonCalled(name: string): string | null {
  const want = name.trim().toLowerCase();
  const found = (zhNames as [string, string, string][]).find((n) => n[0].toLowerCase() === want || n[1] === want || n[2] === want);
  return found ? found[0] : null;
}

function withoutNicknames(typed: string, own: ReadonlyMap<string, string>): string {
  const lower = typed.toLowerCase();
  const all = [...own, ...[...builtIn].filter(([k]) => !own.has(k))].sort((a, b) => b[0].length - a[0].length);
  for (const [nick, name] of all) {
    const at = lower.indexOf(nick);
    // A nickname in Latin letters must be a whole word, so "zard" doesn't fire inside "Charizard".
    if (at < 0 || (/^[a-z0-9 ]+$/.test(nick) && !new RegExp(`(^|\\s)${nick.replace(/[^a-z0-9 ]/g, '')}(\\s|$)`).test(lower))) continue;
    return `${typed.slice(0, at)} ${name} ${typed.slice(at + nick.length)}`.replace(/\s+/g, ' ').trim();
  }
  return typed;
}

const CJK = /[\u3400-\u9fff]+/;
/** "喷火龙 ex" → ["Charizard ex"]: a Chinese Pokémon name (simplified or traditional) becomes its English one. */
export function englishNames(typed: string, own: ReadonlyMap<string, string> = NONE): string[] {
  const name = withoutNicknames(typed, own);
  const zh = CJK.exec(name)?.[0];
  if (!zh) return [name];
  const names = zhNames as [string, string, string][];
  const exact = names.filter((n) => n[1] === zh || n[2] === zh);
  const found = exact.length ? exact : zh.length >= 2 ? names.filter((n) => n[1].includes(zh) || n[2].includes(zh)) : [];
  return found.slice(0, 6).map((n) => name.replace(zh, ` ${n[0]} `).replace(/\s+/g, ' ').trim());
}

/** A name as printed, tidied: the card database has a few in all lower case ("miki kudo"). */
export function artistName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name || /^n\/a$/i.test(name)) return '';
  return /[A-Z]/.test(name) ? name : name.replace(/(^|[\s.-])([a-z])/g, (_m, gap: string, letter: string) => gap + letter.toUpperCase());
}

let artistList: { at: number; names: string[] } | null = null;
/** Everyone who has drawn a card, each once. Read once and kept for half a day. */
async function allArtists(): Promise<string[]> {
  if (artistList && Date.now() - artistList.at < 12 * 3600_000) return artistList.names;
  const raw = await getJson<string[]>(`${API}/illustrators`);
  const byKey = new Map<string, string>();
  for (const r of raw) {
    // The few entries that are two credits run together, or carry stray quotes, are the database's own slips.
    if (typeof r !== 'string' || /["/]|&|\d{3}/.test(r)) continue;
    const name = artistName(r);
    if (name.length >= 2 && !byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  }
  artistList = { at: Date.now(), names: [...byKey.values()].sort((a, b) => a.localeCompare(b)) };
  return artistList.names;
}

/** Artists whose name holds what was typed: those starting with it (or with a word starting with it) first. Six at most. */
export async function artistsCalled(typed: string): Promise<string[]> {
  const want = typed.replace(/\s+/g, ' ').trim().toLowerCase();
  if (want.length < 2 || CJK.test(want)) return [];
  const rank = (n: string) => {
    const l = n.toLowerCase();
    return l.startsWith(want) ? 0 : l.split(/[\s.-]+/).some((w) => w.startsWith(want)) ? 1 : l.includes(want) ? 2 : 3;
  };
  return (await allArtists())
    .map((n) => [rank(n), n] as const)
    .filter(([r]) => r < 3)
    .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))
    .slice(0, 6)
    .map(([, n]) => n);
}

/** What a search is kept inside: one expansion, one artist's cards, or both. */
export interface Within {
  set?: string;
  artist?: string;
}
/** How many cards one answer holds: more when looking through an expansion or an artist's work than for a bare name. */
export const MOST_HITS = 150;
export const MOST_WITHIN = 400;

/**
 * Search by name; cards that hold the name as whole words come first ("mew": Mew, then Mewtwo). A number in the query narrows to that card number ("umbreon 215"). Newest sets first.
 * `own` is the searcher's own nicknames. `within` keeps the search inside an expansion or an artist's
 * cards; there, a number alone or nothing typed at all is a fair search too.
 */
export async function search(query: string, fancyOnly = false, own: ReadonlyMap<string, string> = NONE, within: Within = {}): Promise<Hit[]> {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const numbers = words.filter((w) => /^\d+$/.test(w)).map((w) => String(Number(w)));
  const typed = words.filter((w) => !/^\d+$/.test(w)).join(' ');
  const names = englishNames(typed, own).filter((n) => n.length >= 2);
  const narrowed = !!(within.set || within.artist);
  // Something typed that names nothing (one letter, a Chinese word that is no Pokémon) finds nothing, inside a filter too.
  if (names.length === 0 && (!narrowed || typed.length > 0)) return [];
  const inside = (within.set ? `&set.id=${encodeURIComponent(`eq:${within.set}`)}` : '') + (within.artist ? `&illustrator=${encodeURIComponent(within.artist)}` : '') + fancyPart(fancyOnly);
  const asks = names.length > 0 ? names.flatMap(spellings).map((n) => `${API}/cards?name=${encodeURIComponent(n)}${inside}`) : [`${API}/cards?${inside.slice(1)}`];
  const [index, ...lists] = await Promise.all([allSeries(), ...asks.map((url) => getJson<Brief[]>(url))]);
  const seen = new Set<string>();
  const numberOf = (c: Brief) => Number(c.localId.replace(/\D/g, '') || NaN);
  // Inside a filter cards stay in number order; over every card the Pokémon that was named comes before longer names that hold it.
  const partial = (c: Brief) => (narrowed || names.some((n) => holdsWhole(c.name, n)) ? 0 : 1);
  const hits = lists
    .flat()
    .filter((c) => index.names.has(setOf(c.id)) && (!within.set || setOf(c.id) === within.set) && !seen.has(c.id) && seen.add(c.id))
    .filter((c) => numbers.length === 0 || numbers.includes(String(numberOf(c))))
    .sort((a, b) => partial(a) - partial(b) || (index.order.get(setOf(b.id)) ?? -1) - (index.order.get(setOf(a.id)) ?? -1) || (narrowed ? (numberOf(a) || 0) - (numberOf(b) || 0) || a.localId.localeCompare(b.localId) : 0))
    .slice(0, narrowed ? MOST_WITHIN : MOST_HITS)
    .map((c) => ({ id: c.id, name: c.name, number: c.localId, setName: index.names.get(setOf(c.id)) ?? setOf(c.id), image: c.image ?? null }));
  return withPictures(hits);
}

/** The cards of a set with exactly this rarity, for the pack simulator. */
export async function cardsOfRarity(setId: string, rarity: string): Promise<Hit[]> {
  const index = await allSeries();
  const cards = await getJson<Brief[]>(`${API}/cards?set.id=${encodeURIComponent(`eq:${setId}`)}&rarity=${encodeURIComponent(`eq:${rarity}`)}`);
  return cards.filter((c) => setOf(c.id) === setId).map((c) => ({ id: c.id, name: c.name, number: c.localId, setName: index.names.get(setId) ?? setId, image: c.image ?? null }));
}

const wholeSets = new Map<string, { at: number; cards: Hit[] }>();
/** Every card of a set, kept for half a day (the scanner looks cards up by their printed number). */
export async function wholeSet(setId: string): Promise<Hit[]> {
  const kept = wholeSets.get(setId);
  if (kept && Date.now() - kept.at < 12 * 3600_000) return kept.cards;
  const index = await allSeries();
  const cards = (await getJson<{ cards: Brief[] }>(`${API}/sets/${encodeURIComponent(setId)}`)).cards.map((c) => ({ id: c.id, name: c.name, number: c.localId, setName: index.names.get(setId) ?? setId, image: c.image ?? null }));
  wholeSets.set(setId, { at: Date.now(), cards });
  return cards;
}

/** English Pokémon names, longest first, for spotting one in text read off a photo. */
export const pokemonNames = (zhNames as [string, string, string][]).map((n) => n[0]).sort((a, b) => b.length - a.length);

/** The cards of one set, in number order; all of them or only the illustration rares and high rarities. */
export async function setCards(setId: string, fancyOnly: boolean): Promise<Hit[]> {
  const index = await allSeries();
  const cards = fancyOnly ? await getJson<Brief[]>(`${API}/cards?set.id=${encodeURIComponent(`eq:${setId}`)}${fancyPart(true)}`) : (await getJson<{ cards: Brief[] }>(`${API}/sets/${encodeURIComponent(setId)}`)).cards;
  const setName = index.names.get(setId) ?? setId;
  return withPictures(cards.filter((c) => setOf(c.id) === setId).map((c) => ({ id: c.id, name: c.name, number: c.localId, setName, image: c.image ?? null })));
}
