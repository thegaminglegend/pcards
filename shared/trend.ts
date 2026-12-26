import type { PricePoint, Trend } from './types.ts';

const DAY = 86_400_000;
const day = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The last price on or before `daysAgo` days before the newest point; null if the history doesn't reach back that far. */
function priceAgo(points: PricePoint[], daysAgo: number): number | null {
  const last = points[points.length - 1];
  if (!last) return null;
  const want = day(last.d) - daysAgo * DAY;
  // Allow a few days' slack, since older history is weekly.
  if (day(points[0]!.d) > want + 4 * DAY) return null;
  let found: number | null = null;
  for (const pt of points) {
    if (day(pt.d) <= want) found = pt.p;
    else break;
  }
  return found ?? points[0]!.p;
}

const change = (now: number, then: number | null) => (then && then > 0 ? now / then - 1 : null);

/** Reads a card's price history (oldest first) into the numbers the wish list shows. */
export function readTrend(points: PricePoint[]): Trend {
  const last = points[points.length - 1];
  if (!last) return { now: null, d7: null, d30: null, d90: null, low: null, high: null, lowDate: null, highDate: null, stableDays: 0, nearLow: false, verdict: 'new' };
  const now = last.p;
  let low = points[0]!;
  let high = points[0]!;
  for (const pt of points) {
    if (pt.p <= low.p) low = pt;
    if (pt.p > high.p) high = pt;
  }
  // Walk back from today while the price stays within 5% of today's.
  let stableFrom = last;
  for (let i = points.length - 1; i >= 0; i--) {
    const pt = points[i]!;
    if (Math.abs(pt.p / now - 1) > 0.05) break;
    stableFrom = pt;
  }
  const stableDays = Math.round((day(last.d) - day(stableFrom.d)) / DAY);
  const d7 = change(now, priceAgo(points, 7));
  const d30 = change(now, priceAgo(points, 30));
  const d90 = change(now, priceAgo(points, 90));
  const span = (day(last.d) - day(points[0]!.d)) / DAY;
  const lead = d30 ?? d7;
  let verdict: Trend['verdict'] = 'stable';
  if (span < 6 || lead === null) verdict = 'new';
  else if (lead <= -0.08) verdict = 'dropping';
  else if (lead >= 0.08) verdict = 'rising';
  return { now, d7, d30, d90, low: low.p, high: high.p, lowDate: low.d, highDate: high.d, stableDays, nearLow: span >= 30 && now <= low.p * 1.05, verdict };
}
