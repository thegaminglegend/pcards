import { mkdirSync, mkdtempSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { buildPriceIndex, daysIn, openPriceIndex, type DayPrices } from './priceIndex.ts';

const dir = mkdtempSync(join(tmpdir(), 'wishlist-index-'));
const archive = join(dir, 'archive');
const file = join(dir, 'price-index.bin');
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const keep = (n: number, prices: DayPrices) => writeFileSync(join(archive, `${day(n)}.json.gz`), gzipSync(JSON.stringify(prices)));

beforeAll(() => {
  mkdirSync(archive);
  keep(3, { 7: [['holofoil', 83.34, 70.01]], 8: [['normal', 0.05, null], ['reverseholofoil', 1.1, 1]] });
  keep(2, { 8: [['normal', 0.06, 0.01]] });
  keep(1, { 7: [['holofoil', 213710.77, null]], 8: [['normal', 0.07, null], ['reverseholofoil', 1.3, 1.2]], 9: [['holofoil', 0, 0]] });
  keep(500, { 7: [['holofoil', 1, 1]] });
  writeFileSync(join(archive, `${day(4)}.missing`), '');
  buildPriceIndex(archive, file);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('a history is every kept day of that printing, to the cent', () => {
  const index = openPriceIndex(file)!;
  expect([...index.days]).toEqual([day(3), day(2), day(1)]);
  expect(index.read(7, 'holofoil')).toEqual([{ d: day(3), p: 83.34, low: 70.01 }, { d: day(1), p: 213710.77, low: null }]);
  expect(index.read(9, 'holofoil')).toEqual([{ d: day(1), p: 0, low: 0 }]);
  expect(index.read(1234, 'normal')).toEqual([]);
  // On a day with only one printing priced, that one stands for the card, as when a day file is read by itself.
  expect(index.read(8, 'reverseholofoil').map((p) => p.p)).toEqual([1.1, 0.06, 1.3]);
  expect(index.read(8, 'unlimited').map((p) => p.p)).toEqual([0.06]);
  index.close();
});

test('days older than the pages show are left out, and nothing half-made is left behind', () => {
  expect(daysIn(archive)).toHaveLength(3);
  expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
});

test('a missing or cut-off index is not used', () => {
  expect(openPriceIndex(join(dir, 'none.bin'))).toBeNull();
  const cut = join(dir, 'cut.bin');
  buildPriceIndex(archive, cut);
  truncateSync(cut, 60);
  expect(openPriceIndex(cut)).toBeNull();
});

test('the weekly days are the same ones tomorrow', async () => {
  vi.stubEnv('DATA_DIR', join(dir, 'data'));
  const { wantedDates } = await import('./history.ts');
  const now = Date.UTC(2026, 11, 30, 6);
  const today = wantedDates(now);
  expect(today.length).toBeGreaterThan(80);
  expect(today.length).toBeLessThan(86);
  const known = new Set(today);
  // A week later only that week's own seven days are new.
  expect(wantedDates(now + 7 * 86_400_000).filter((d) => !known.has(d))).toHaveLength(7);
  vi.unstubAllEnvs();
});
