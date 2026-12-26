import type { Trend, WishCard } from '../shared/types.ts';
import { t } from './i18n/index.ts';

const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

/** $4.25, $38.50, $299, $2,069 */
export const money = (n: number | null | undefined) => (n == null ? '—' : n >= 100 ? whole.format(n) : cents.format(n));

export const pct = (f: number) => `${Math.abs(f * 100) < 10 ? Math.abs(f * 100).toFixed(1) : Math.round(Math.abs(f * 100))}%`;

/** Down is good news on a wish list, so a fall is 'good' and a climb is 'bad'. Under 1% is flat. */
export function direction(f: number | null): 'down' | 'up' | 'flat' | 'none' {
  if (f == null) return 'none';
  return f <= -0.01 ? 'down' : f >= 0.01 ? 'up' : 'flat';
}
export const arrow = { down: '▼', up: '▲', flat: '–', none: '' } as const;
/** A fall is good news for a card we want; a rise is good news for one we own. */
export const mood = (dir: 'down' | 'up' | 'flat' | 'none', owned: boolean) => (dir === 'flat' || dir === 'none' ? dir : (dir === 'up') === owned ? 'good' : 'bad');

/** 2026-12-21 → "21 Dec" (12月21日 in Chinese), with the year when it isn't this one. */
export function shortDate(d: string, withYear = false) {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return t.format.date(day, m, withYear || y !== new Date().getFullYear() ? y : undefined);
}

const span = (days: number) => (days >= 60 ? t.format.months(Math.round(days / 30)) : days >= 14 ? t.format.weeks(Math.round(days / 7)) : t.format.days(days));

/** One plain sentence about where the price is going. */
export function story(trend: Trend): string {
  if (trend.now == null) return t.format.noPrice;
  if (trend.verdict === 'new') return '';
  // Only what the numbers plainly show; nothing when there's nothing worth saying.
  if (trend.nearLow) return t.format.atLowest;
  if (trend.stableDays >= 21) return t.format.held(money(trend.now), span(trend.stableDays));
  return '';
}

export const underTarget = (c: WishCard) => c.list === 'wish' && c.target != null && c.trend.now != null && c.trend.now <= c.target;

/** Which shine a card gets: none for plain cards, a band of foil for holos, a full sheet for the fancy ones. */
export function foilFor(rarity: string, variant: string): 'none' | 'holo' | 'full' {
  const r = rarity.toLowerCase();
  if (/illustration|secret|ultra|hyper|rainbow|full art|shiny|amazing|radiant|crown|gold|mega/.test(r)) return 'full';
  if (/holo|double|rare/.test(r) || /holo|reverse/i.test(variant)) return /^(common|uncommon)$/.test(r) && !/holo|reverse/i.test(variant) ? 'none' : 'holo';
  return 'none';
}
