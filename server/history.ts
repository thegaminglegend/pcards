/**
 * Price history. tcgcsv.com keeps a free archive of every day's TCGplayer prices, one 7z file a day
 * (about 4 MB, every card game). For each day we want, this downloads the file, keeps only the
 * Pokémon prices as a small gzipped JSON in data/archive/, and writes the wish list's cards into the
 * prices table. A card added later is filled in from the kept files without downloading again.
 * Prices belong to a card and a printing, not to a collection: two people with the same card share
 * one history, and each round covers every collection's cards once.
 */
import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gunzipSync, gzipSync } from 'node:zlib';
import sevenBin from '7zip-bin';
import { DATA_DIR, priceKey, pricedGroups, savePrice, type Priced } from './db.ts';
import { variantKey } from './variant.ts';

const run = promisify(execFile);
const ARCHIVE = join(DATA_DIR, 'archive');
const POKEMON = '3';
const DAY = 86_400_000;
/** productId → [printing, market, low][] */
type DayPrices = Record<string, [string, number, number | null][]>;

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Every day for the last five weeks, then one a week back to a year ago. Newest first. */
export function wantedDates(now = Date.now()): string[] {
  const out: string[] = [];
  for (let i = 0; i <= 35; i++) out.push(iso(now - i * DAY));
  for (let i = 42; i <= 365; i += 7) out.push(iso(now - i * DAY));
  return out;
}

const fileOf = (d: string) => join(ARCHIVE, `${d}.json.gz`);
const missingOf = (d: string) => join(ARCHIVE, `${d}.missing`);
export const haveDay = (d: string) => existsSync(fileOf(d)) || existsSync(missingOf(d));

function readDay(d: string): DayPrices | null {
  return existsSync(fileOf(d)) ? (JSON.parse(gunzipSync(readFileSync(fileOf(d))).toString()) as DayPrices) : null;
}

async function fetchDay(d: string): Promise<DayPrices | null> {
  const res = await fetch(`https://tcgcsv.com/archive/tcgplayer/prices-${d}.ppmd.7z`, { signal: AbortSignal.timeout(120_000), headers: { 'user-agent': 'card-wishlist/0.1 (personal wish list)' } });
  if (res.status === 404 || res.status === 403) {
    // Today's file isn't published until the evening (UTC); an old day that's missing stays missing.
    if (Date.now() - Date.parse(d) > 3 * DAY) writeFileSync(missingOf(d), '');
    return null;
  }
  if (!res.ok) throw new Error(`${res.status} fetching prices for ${d}`);
  const tmp = mkdtempSync(join(tmpdir(), 'wishlist-'));
  try {
    writeFileSync(join(tmp, 'p.7z'), Buffer.from(await res.arrayBuffer()));
    // npm unpacks 7za without its run bit. In the container the file is root's and already runnable
    // (the Dockerfile sees to it), so not being allowed to change it there is fine.
    try {
      chmodSync(sevenBin.path7za, 0o755);
    } catch {
      /* not ours to change */
    }
    await run(sevenBin.path7za, ['x', '-y', `-o${join(tmp, 'out')}`, join(tmp, 'p.7z'), `-i!*/${POKEMON}/*`], { maxBuffer: 1 << 24 });
    const root = join(tmp, 'out', d, POKEMON);
    const day: DayPrices = {};
    for (const group of readdirSync(root)) {
      const file = join(root, group, 'prices');
      if (!existsSync(file)) continue;
      const rows = (JSON.parse(readFileSync(file, 'utf8')) as { results?: { productId: number; marketPrice: number | null; midPrice: number | null; lowPrice: number | null; subTypeName: string }[] }).results ?? [];
      for (const r of rows) {
        const p = r.marketPrice ?? r.midPrice;
        if (p == null) continue;
        (day[r.productId] ??= []).push([variantKey(r.subTypeName), p, r.lowPrice]);
      }
    }
    writeFileSync(fileOf(d), gzipSync(JSON.stringify(day)));
    return day;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function apply(d: string, day: DayPrices, cards: Priced[]) {
  for (const c of cards) {
    if (c.product_id == null) continue;
    const rows = day[c.product_id];
    const row = rows?.find((r) => r[0] === variantKey(c.variant)) ?? (rows?.length === 1 ? rows[0] : undefined);
    if (row) savePrice(c.id, c.variant, d, row[1], row[2], false);
  }
}

const gunzipAsync = promisify(gunzip);
const looked = new Map<string, { at: number; points: { d: string; p: number; low: number | null }[] }>();
/** The price history of any card, on a list or not, read from the kept files without blocking other requests. Kept for ten minutes. */
export function historyOf(productId: number, variant: string) {
  const key = `${productId}:${variantKey(variant)}`;
  const kept = looked.get(key);
  if (kept && Date.now() - kept.at < 600_000) return Promise.resolve(kept.points);
  // Each reading opens every kept file (seconds of work), so they go one at a time, and when a few
  // are already waiting the next is turned away instead of piling up.
  if (queued >= 6) return Promise.reject(new Error('busy'));
  queued++;
  const turn = reading.then(() => readHistory(productId, variant, key));
  reading = turn.then(
    () => void queued--,
    () => void queued--,
  );
  return turn;
}
let reading: Promise<unknown> = Promise.resolve();
let queued = 0;
async function readHistory(productId: number, variant: string, key: string) {
  const again = looked.get(key);
  if (again && Date.now() - again.at < 600_000) return again.points;
  const points: { d: string; p: number; low: number | null }[] = [];
  for (const f of readdirSync(ARCHIVE)) {
    if (!f.endsWith('.json.gz')) continue;
    const day = JSON.parse((await gunzipAsync(await readFile(join(ARCHIVE, f)))).toString()) as DayPrices;
    const rows = day[productId];
    const row = rows?.find((r) => r[0] === variantKey(variant)) ?? (rows?.length === 1 ? rows[0] : undefined);
    if (row) points.push({ d: f.slice(0, 10), p: row[1], low: row[2] });
    await new Promise((r) => setImmediate(r));
  }
  points.sort((a, b) => a.d.localeCompare(b.d));
  if (looked.size > 200) looked.clear();
  looked.set(key, { at: Date.now(), points });
  return points;
}

let newest: { file: string; day: DayPrices } | null = null;
/** A card's price on the most recent day kept, for cards the card database has no price for. That one day stays in memory. */
export async function latestPrice(productId: number, variant: string): Promise<number | null> {
  const file = readdirSync(ARCHIVE).filter((f) => f.endsWith('.json.gz')).sort().at(-1);
  if (!file) return null;
  if (newest?.file !== file) newest = { file, day: JSON.parse((await gunzipAsync(await readFile(join(ARCHIVE, file)))).toString()) as DayPrices };
  const rows = newest.day[productId];
  const row = rows?.find((r) => r[0] === variantKey(variant)) ?? (rows?.length === 1 ? rows[0] : undefined);
  return row ? row[1] : null;
}

const waiting = new Map<string, Priced>();
let filling = false;

/**
 * Fills a card's history from the days already kept on disk. Reading them all takes a couple of
 * seconds, so it happens after the card is added, a file at a time with room for other requests in
 * between, and cards added close together share one pass.
 */
export function backfillCard(card: Priced) {
  waiting.set(priceKey(card), { id: card.id, variant: card.variant, product_id: card.product_id });
  if (!filling) void fill();
}

async function fill() {
  filling = true;
  try {
    while (waiting.size) {
      const cards = [...waiting.values()];
      waiting.clear();
      for (const f of readdirSync(ARCHIVE)) {
        if (!f.endsWith('.json.gz')) continue;
        const day = JSON.parse((await gunzipAsync(await readFile(join(ARCHIVE, f)))).toString()) as DayPrices;
        apply(f.slice(0, 10), day, cards);
        await new Promise((r) => setImmediate(r));
      }
    }
  } catch {
    /* the three-hourly round fills in whatever was missed */
  } finally {
    filling = false;
  }
}

export const progress = { done: 0, wanted: 0, working: false };

/** Downloads whichever wanted days are missing, newest first, one at a time. */
export async function syncHistory(log: (msg: string) => void) {
  if (progress.working) return;
  progress.working = true;
  try {
    const dates = wantedDates();
    progress.wanted = dates.length;
    progress.done = dates.filter(haveDay).length;
    let failed = 0;
    for (const d of dates) {
      if (haveDay(d)) continue;
      try {
        const day = await fetchDay(d);
        if (day) apply(d, day, pricedGroups().map((g) => g[0]!));
        if (haveDay(d)) progress.done++;
        failed = 0;
      } catch (err) {
        log(`history ${d}: ${(err as Error).message}`);
        // The archive isn't answering: leave it for the next round instead of asking 80 more times.
        if (++failed >= 3 || /^429/.test((err as Error).message)) break;
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  } finally {
    progress.working = false;
  }
}
