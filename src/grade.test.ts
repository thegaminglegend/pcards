import { describe, expect, it } from 'vitest';
import { centringScore, gradeOf, letterOf, partOf, wholeCard } from './grade.ts';

const EDGE = { top: 'none', right: 'none', bottom: 'none', left: 'none' } as const, CORNER = { 'top-left': 'none', 'top-right': 'none', 'bottom-right': 'none', 'bottom-left': 'none' } as const;
const made = (leftRight: number | null, topBottom: number | null, o: { edges?: object; corners?: object; wear?: null; dots?: number; read?: number; marks?: null; trust?: 'good' | 'rough' } = {}) =>
  gradeOf({
    centering: { measurable: leftRight !== null || topBottom !== null, leftRight, topBottom, trust: o.trust ?? 'good' },
    wear: o.wear === null ? null : ({ edges: { ...EDGE, ...o.edges }, corners: { ...CORNER, ...o.corners }, spots: [] } as never),
    marks: o.marks === null ? null : { area: 'whole', read: o.read ?? 1, dots: Array.from({ length: o.dots ?? 0 }, () => ({ x: 0, y: 0, width: 4, height: 4 })) },
  });

describe('the grade', () => {
  it('gives a perfect card 100 and an S, and keeps 55/45 at the top', () => {
    expect(made(50, 50)).toMatchObject({ score: 100, letter: 'S', rough: false });
    expect(centringScore(5)).toBe(95);
    expect(letterOf(made(55, 47).score!)).toBe('S');
  });
  it('goes down as centring goes off, whichever way', () => {
    const at = [50, 52, 55, 60, 65, 70, 80, 95].map((v) => centringScore(Math.abs(v - 50)));
    expect([...at].sort((a, b) => b - a)).toEqual(at);
    expect(made(60, 50).score).toBe(made(40, 50).score);
    expect(made(50, 60).score).toBe(made(60, 50).score);
  });
  it('lets one bad fault decide more than the average would', () => {
    const g = made(50, 50, { edges: { top: 'heavy', left: 'heavy' }, corners: { 'top-left': 'heavy' } });
    expect(g.parts).toEqual({ centring: 100, edges: 46, dots: 100 });
    expect(g.score!).toBeLessThan((100 + 46 + 100) / 3);
  });
  it('never calls clean what was not read', () => {
    expect(made(50, 50, { wear: null, marks: null }).parts).toEqual({ centring: 100, edges: null, dots: null });
    expect(made(50, 50, { edges: { top: 'unclear', right: 'unclear', bottom: 'unclear', left: 'unclear' }, corners: { 'top-left': 'unclear' } }).parts.edges).toBeNull();
    expect(made(50, 50, { read: 0.3 }).parts.dots).toBeNull();
    expect(made(null, null, { wear: null, marks: null })).toMatchObject({ score: null, letter: null });
  });
  it('gives no S to a side with something unread, but lets the back speak for the edges of the card', () => {
    const silver = made(50, 50, { wear: null, marks: null });
    expect(silver).toMatchObject({ score: 94, letter: 'A', held: true, read: 100 });
    expect(made(60, 50, { wear: null }).held).toBe(false);
    expect(wholeCard(silver, made(50, 50))!.letter).toBe('S');
    expect(wholeCard(made(50, 50), made(50, 50, { marks: null }))!.letter).toBe('A');
    // One side with a flaw, or read only roughly: no S for the card.
    expect(wholeCard(silver, made(50, 50, { edges: { left: 'light' }, dots: 1 }))!.letter).toBe('A');
    expect(made(50, 50, { trust: 'rough' })).toMatchObject({ letter: 'A', held: true });
    expect(wholeCard(made(50, 50, { trust: 'rough' }), made(50, 50))!.letter).toBe('A');
  });
  it('says when it is rough, and joins two sides', () => {
    expect(made(50, 50, { trust: 'rough' }).rough).toBe(true);
    const card = wholeCard(made(50, 50), made(65, 50))!;
    expect(card.score).toBeGreaterThan(made(65, 50).score!);
    expect(card.score).toBeLessThan(made(50, 50).score!);
    expect(wholeCard(made(50, 50), made(null, null, { wear: null, marks: null }))).toBeNull();
  });
  it("sorts the library's sentences by part", () => {
    expect(partOf('Centring 52/48 left to right. Good reading: take it as good to about 2 either way.')).toBe('centring');
    expect(partOf('A little whitening: left edge.')).toBe('edges');
    expect(partOf('1 white dot found, ringed on the picture. Check by eye: dust looks the same.')).toBe('dots');
    expect(partOf('There is glare on the card. Tilt it until the light is off it.')).toBeNull();
  });
});
