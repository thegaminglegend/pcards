/**
 * The kept price files, turned round. Each file in data/archive/ is one day of every card; a card's
 * history needs one line from each of them, and reading a year of files took the Raspberry Pi fifteen
 * seconds. This makes one file, data/price-index.bin, with each card's days side by side, so a history
 * is one short read. It holds nothing the day files don't: delete it and it is made again.
 *
 * The file: the header's length (4 bytes), the header (JSON), then a row per card and printing with
 * two whole numbers a day, the market and low price in cents plus one (0 is no price that day).
 */
import { closeSync, fstatSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/** productId → [printing, market, low][] */
export type DayPrices = Record<string, [string, number, number | null][]>;
export interface ArchivePoint {
  d: string;
  p: number;
  low: number | null;
}
interface Header {
  days: string[];
  /** productId → its printings, in the order their rows are written; `at` is the first one's row. */
  products: Record<string, { at: number; kinds: string[] }>;
}

/** A year of history is what the pages show; older days stay on disk but aren't read. */
const LONGEST = 400 * 86_400_000;
/** The days kept in a folder of day files, oldest first. */
export function daysIn(archive: string, now = Date.now()): string[] {
  const since = new Date(now - LONGEST).toISOString().slice(0, 10);
  return readdirSync(archive)
    .filter((f) => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(f))
    .map((f) => f.slice(0, 10))
    .filter((d) => d >= since)
    .sort();
}

const toCents = (x: number | null) => (x == null ? 0 : Math.round(x * 100) + 1);
const fromCents = (n: number) => (n === 0 ? null : (n - 1) / 100);

/** Reads every day file and writes the index beside itself first, so a half-made one is never used. Seconds of work: run it in a process of its own. */
export function buildPriceIndex(archive: string, file: string) {
  const days = daysIn(archive);
  const width = days.length * 2;
  const rows = new Map<string, Map<string, Uint32Array>>();
  days.forEach((d, i) => {
    const day = JSON.parse(gunzipSync(readFileSync(join(archive, `${d}.json.gz`))).toString()) as DayPrices;
    for (const [product, prices] of Object.entries(day)) {
      let kinds = rows.get(product);
      if (!kinds) rows.set(product, (kinds = new Map()));
      for (const [kind, p, low] of prices) {
        let row = kinds.get(kind);
        if (!row) kinds.set(kind, (row = new Uint32Array(width)));
        // The first of two lines for one printing counts, as it does when a day file is read by itself.
        if (row[i * 2]) continue;
        row[i * 2] = toCents(p);
        row[i * 2 + 1] = toCents(low);
      }
    }
  });
  const header: Header = { days, products: {} };
  let at = 0;
  for (const [product, kinds] of rows) {
    header.products[product] = { at, kinds: [...kinds.keys()] };
    at += kinds.size;
  }
  const tmp = `${file}.${process.pid}.tmp`;
  const out = openSync(tmp, 'w');
  try {
    const head = Buffer.from(JSON.stringify(header));
    const size = Buffer.alloc(4);
    size.writeUInt32LE(head.length);
    writeSync(out, size);
    writeSync(out, head);
    for (const kinds of rows.values()) for (const row of kinds.values()) writeSync(out, new Uint8Array(row.buffer));
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  } finally {
    closeSync(out);
  }
  renameSync(tmp, file);
}

export interface PriceIndex {
  days: Set<string>;
  read: (product: number, kind: string) => ArchivePoint[];
  close: () => void;
}

/** Opens the index, or null when there is none that can be used. */
export function openPriceIndex(file: string): PriceIndex | null {
  let fd: number;
  try {
    fd = openSync(file, 'r');
  } catch {
    return null;
  }
  try {
    const size = Buffer.alloc(4);
    readSync(fd, size, 0, 4, 0);
    const length = size.readUInt32LE();
    const head = Buffer.alloc(length);
    readSync(fd, head, 0, length, 4);
    const { days, products } = JSON.parse(head.toString()) as Header;
    const start = 4 + length;
    const width = days.length * 8;
    const count = Object.values(products).reduce((n, p) => n + p.kinds.length, 0);
    if (fstatSync(fd).size !== start + count * width) throw new Error('cut short');
    return {
      days: new Set(days),
      read(product, kind) {
        const found = products[product];
        if (!found || days.length === 0) return [];
        const block = Buffer.alloc(found.kinds.length * width);
        readSync(fd, block, 0, block.length, start + found.at * width);
        const want = found.kinds.indexOf(kind);
        const cents = (row: number, i: number, low: 0 | 4) => block.readUInt32LE(row * width + i * 8 + low);
        const points: ArchivePoint[] = [];
        for (let i = 0; i < days.length; i++) {
          // The printing asked for, or the only one priced that day (see `rowOf` in history.ts).
          let row = want >= 0 && cents(want, i, 0) ? want : -1;
          if (row < 0) {
            const priced = found.kinds.map((_, k) => k).filter((k) => cents(k, i, 0));
            if (priced.length !== 1) continue;
            row = priced[0]!;
          }
          points.push({ d: days[i]!, p: fromCents(cents(row, i, 0))!, low: fromCents(cents(row, i, 4)) });
        }
        return points;
      },
      close: () => closeSync(fd),
    };
  } catch {
    closeSync(fd);
    return null;
  }
}
