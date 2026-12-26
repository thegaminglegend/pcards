import { describe, expect, it } from 'vitest';
import { readTrend } from './trend.ts';
import type { PricePoint } from './types.ts';

const series = (prices: number[], step = 1): PricePoint[] =>
  prices.map((p, i) => ({ d: new Date(Date.UTC(2026, 0, 1) + i * step * 86_400_000).toISOString().slice(0, 10), p }));

describe('readTrend', () => {
  it('has nothing to say about an empty history', () => {
    expect(readTrend([]).verdict).toBe('new');
    expect(readTrend([]).now).toBeNull();
  });
  it('sees a drop over the month', () => {
    const t = readTrend(series(Array.from({ length: 61 }, (_, i) => 100 - i * 0.5)));
    expect(t.verdict).toBe('dropping');
    expect(t.d30).toBeCloseTo(70 / 85 - 1, 3);
    expect(t.nearLow).toBe(true);
  });
  it('sees a rise', () => {
    expect(readTrend(series(Array.from({ length: 40 }, (_, i) => 50 + i))).verdict).toBe('rising');
  });
  it('counts how long a price has held', () => {
    const t = readTrend(series([...Array(20).fill(80), ...Array(45).fill(60)]));
    expect(t.verdict).toBe('stable');
    expect(t.stableDays).toBe(44);
  });
  it('does not guess a 90-day change from a short history', () => {
    expect(readTrend(series(Array(20).fill(10))).d90).toBeNull();
  });
  it('reads weekly history too', () => {
    const t = readTrend(series([100, 100, 100, 100, 100, 80], 7));
    expect(t.d30).toBeCloseTo(-0.2, 3);
  });
});
