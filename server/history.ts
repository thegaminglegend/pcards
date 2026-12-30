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
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzip, gzipSync } from 'node:zlib';
import sevenBin from '7zip-bin';
import { DATA_DIR, db, priceKey, pricedGroups, savePrice, type Priced } from './db.ts';
import { daysIn, openPriceIndex, type ArchivePoint, type DayPrices, type PriceIndex } from './priceIndex.ts';
import { variantKey } from './variant.ts';

const run = promisify(execFile);
const ARCHIVE = join(DATA_DIR, 'archive');
const POKEMON = '3';
const DAY = 86_400_000;

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Every day for the last five weeks, then one a week back to a year ago. Newest first. The weekly ones
 * are always the same weekday: counted back from today instead, they were seven different days each
 * week, and by the end every day of the year had been downloaded.
 */
export function wantedDates(now = Date.now()): string[] {
  const out: string[] = [];
  for (let i = 0; i <= 35; i++) out.push(iso(now - i * DAY));
  for (let i = 36; i <= 365; i++) if (Math.floor((now - i * DAY) / DAY) % 7 === 0) out.push(iso(now - i * DAY));
  return out;
}

const fileOf = (d: string) => join(ARCHIVE, `${d}.json.gz`);
const missingOf = (d: string) => join(ARCHIVE, `${d}.missing`);
export const haveDay = (d: string) => existsSync(fileOf(d)) || existsSync(missingOf(d));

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

/** A card's line in a day's prices: the printing it is, or the only one there. */
const rowOf = (day: DayPrices, product: number, variant: string) => {
  const rows = day[product];
  return rows?.find((r) => r[0] === variantKey(variant)) ?? (rows?.length === 1 ? rows[0] : undefined);
};

function apply(d: string, day: DayPrices, cards: Priced[]) {
  for (const c of cards) {
    if (c.product_id == null) continue;
    const row = rowOf(day, c.product_id, c.variant);
    if (row) savePrice(c.id, c.variant, d, row[1], row[2], false);
  }
}

const gunzipAsync = promisify(gunzip);
const readDay = async (d: string) => JSON.parse((await gunzipAsync(await readFile(fileOf(d)))).toString()) as DayPrices;

/* The index: every card's history in one short read. Until it is made (the first minute of a new copy
   of the site) histories are read from the day files, slowly, as they always were. */
const INDEX = join(DATA_DIR, 'price-index.bin');
let index: PriceIndex | null = openPriceIndex(INDEX);
let indexing = false;
/** The kept days the index doesn't have yet: usually none, one for the few seconds after a new day comes in. */
const notIndexed = () => daysIn(ARCHIVE).filter((d) => !index?.days.has(d));
/** Whether a history is a quick read just now. */
export const historyIsQuick = () => index !== null && notIndexed().length <= 2;

/** Makes the index again when days have come in since. The old one answers until the new one is ready. */
export function refreshIndex(log: (msg: string) => void): Promise<void> {
  if (indexing || notIndexed().length === 0) return Promise.resolve();
  indexing = true;
  return new Promise((done) => {
    // The child is started the way this process was (tsx's loader included).
    execFile(process.execPath, [...process.execArgv, fileURLToPath(new URL('./build-price-index.ts', import.meta.url)), ARCHIVE, INDEX], { timeout: 600_000 }, (err) => {
      indexing = false;
      const made = err ? null : openPriceIndex(INDEX);
      if (made) {
        index?.close();
        index = made;
      } else log(`price index: ${err?.message ?? 'could not be read back'}`);
      done();
    });
  });
}

type Points = ArchivePoint[];
async function quickHistory(productId: number, variant: string): Promise<Points> {
  const points = index!.read(productId, variantKey(variant));
  for (const d of notIndexed()) {
    const row = rowOf(await readDay(d), productId, variant);
    if (row) points.push({ d, p: row[1], low: row[2] });
  }
  return points.sort((a, b) => a.d.localeCompare(b.d));
}
/** The price history of any card, on a list or not, without blocking other requests. */
export async function historyOf(productId: number, variant: string): Promise<Points> {
  if (historyIsQuick()) return quickHistory(productId, variant);
  const key = `${productId}:${variantKey(variant)}`;
  const kept = looked.get(key);
  if (kept && Date.now() - kept.at < 600_000) return kept.points;
  // Each reading opens every kept file (seconds of work), so they go one at a time, and when a few
  // are already waiting the next is turned away instead of piling up.
  if (queued >= 6) throw new Error('busy');
  queued++;
  const turn = reading.then(() => readHistory(productId, variant, key));
  reading = turn.then(
    () => void queued--,
    () => void queued--,
  );
  return turn;
}
const looked = new Map<string, { at: number; points: Points }>();
let reading: Promise<unknown> = Promise.resolve();
let queued = 0;
async function readHistory(productId: number, variant: string, key: string): Promise<Points> {
  const again = looked.get(key);
  if (again && Date.now() - again.at < 600_000) return again.points;
  const points: Points = [];
  for (const d of daysIn(ARCHIVE)) {
    // The index became ready while this was waiting or reading: no need to go through the rest.
    if (historyIsQuick()) return quickHistory(productId, variant);
    const row = rowOf(await readDay(d), productId, variant);
    if (row) points.push({ d, p: row[1], low: row[2] });
    await new Promise((r) => setImmediate(r));
  }
  if (looked.size > 200) looked.clear();
  looked.set(key, { at: Date.now(), points });
  return points;
}

let newest: { d: string; day: DayPrices } | null = null;
/** A card's price on the most recent day kept, for cards the card database has no price for. That one day stays in memory. */
export async function latestPrice(productId: number, variant: string): Promise<number | null> {
  const d = daysIn(ARCHIVE).at(-1);
  if (!d) return null;
  if (newest?.d !== d) newest = { d, day: await readDay(d) };
  return rowOf(newest.day, productId, variant)?.[1] ?? null;
}

const waiting = new Map<string, Priced>();
let filling = false;

/**
 * Fills a card's history from the days already kept on disk. With the index that is done when this
 * returns, a few milliseconds. Without it, reading the day files takes many seconds, so it happens
 * behind the answer, a file at a time with room for other requests in between, and cards added close
 * together share one pass.
 */
export async function backfillCard(card: Priced): Promise<void> {
  if (card.product_id == null) return;
  if (historyIsQuick()) return fillQuickly(card);
  waiting.set(priceKey(card), { id: card.id, variant: card.variant, product_id: card.product_id });
  if (!filling) void fill();
}

async function fillQuickly(card: Priced) {
  if (card.product_id == null) return;
  const points = await quickHistory(card.product_id, card.variant);
  db.exec('BEGIN');
  try {
    for (const p of points) savePrice(card.id, card.variant, p.d, p.p, p.low, false);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

async function fill() {
  filling = true;
  try {
    while (waiting.size) {
      const cards = [...waiting.values()];
      waiting.clear();
      for (const d of daysIn(ARCHIVE)) {
        if (historyIsQuick()) {
          for (const c of cards) await fillQuickly(c);
          break;
        }
        apply(d, await readDay(d), cards);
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
    void refreshIndex(log);
  }
}
