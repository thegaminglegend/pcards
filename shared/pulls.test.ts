import { describe, expect, it } from 'vitest';
import { isHit, ODDS, openPack, type Kind, type Pools } from './pulls.ts';

/** A small repeatable random number maker, so the counts below don't wobble between runs. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const pools = (sizes: Partial<Record<Kind, number>>): Pools<string> => {
  const all = { c: 60, u: 40, r: 15, dr: 10, ur: 15, ir: 12, sir: 6, hr: 3, ace: 0, shiny: 0, shinyUr: 0, fut: 0, rgb: 0, classic: 0, pika: 0, ...sizes };
  return Object.fromEntries(Object.entries(all).map(([k, n]) => [k, Array.from({ length: n }, (_, i) => `${k}${i}`)])) as Pools<string>;
};

describe('openPack', () => {
  it('gives ten cards: four commons, three uncommons, then the three special slots', () => {
    const pack = openPack(pools({}), ODDS.sv01!, seeded(1));
    expect(pack).toHaveLength(10);
    expect(pack.slice(0, 4).every((p) => p.kind === 'c' && !p.reverse)).toBe(true);
    expect(pack.slice(4, 7).every((p) => p.kind === 'u' && !p.reverse)).toBe(true);
    expect(new Set(pack.map((p) => p.card)).size).toBe(10);
  });

  it('pulls each kind of hit as often as the odds say', () => {
    const odds = ODDS.sv01!;
    const rand = seeded(7);
    const n = 300_000;
    const seen: Partial<Record<Kind, number>> = {};
    for (let i = 0; i < n; i++) for (const p of openPack(pools({}), odds, rand)) if (isHit(p.kind)) seen[p.kind] = (seen[p.kind] ?? 0) + 1;
    for (const [kind, p] of Object.entries(odds.p)) expect((seen[kind as Kind] ?? 0) / n).toBeCloseTo(p, 2);
  });

  it('never pulls a kind of card the set does not have', () => {
    const rand = seeded(3);
    const none = pools({ hr: 0, ir: 0 });
    for (let i = 0; i < 20_000; i++) for (const p of openPack(none, ODDS.sv01!, rand)) expect(['hr', 'ir']).not.toContain(p.kind);
  });

  it('puts shiny cards in Paldean Fates packs', () => {
    const rand = seeded(5);
    const fates = pools({ shiny: 120, shinyUr: 12 });
    let shiny = 0;
    const n = 100_000;
    for (let i = 0; i < n; i++) if (openPack(fates, ODDS['sv04.5']!, rand)[7]!.kind === 'shiny') shiny++;
    expect(shiny / n).toBeCloseTo(0.2425, 2);
  });

  it('makes a five-card 30th Celebration pack that always ends in a Pikachu', () => {
    const rand = seeded(9);
    const thirtieth = pools({ c: 68, u: 0, r: 18, dr: 12, ir: 18, sir: 10, fut: 2, rgb: 3, classic: 30, pika: 30, ur: 0, hr: 0 });
    const n = 200_000;
    const seen: Partial<Record<Kind, number>> = {};
    for (let i = 0; i < n; i++) {
      const pack = openPack(thirtieth, ODDS['30th']!, rand);
      expect(pack).toHaveLength(5);
      expect(pack[4]!.kind).toBe('pika');
      for (const p of pack) seen[p.kind] = (seen[p.kind] ?? 0) + 1;
    }
    for (const [kind, p] of Object.entries(ODDS['30th']!.p)) expect((seen[kind as Kind] ?? 0) / n).toBeCloseTo(p, 2);
    // The Mew are rare but they do turn up.
    expect(seen.rgb ?? 0).toBeGreaterThan(10);
  });

  it('has odds that fit in their slots', () => {
    for (const o of Object.values(ODDS)) {
      expect((o.p.ace ?? 0) + (o.p.shiny ?? 0)).toBeLessThan(1);
      expect((o.p.hr ?? 0) + (o.p.sir ?? 0) + (o.p.shinyUr ?? 0) + (o.p.ir ?? 0) + (o.p.fut ?? 0) + (o.p.classic ?? 0) + (o.p.rgb ?? 0)).toBeLessThan(1);
      expect((o.p.ur ?? 0) + (o.p.dr ?? 0)).toBeLessThan(1);
    }
  });
});
