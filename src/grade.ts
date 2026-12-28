import type { ConditionReport } from 'card-scanner';

/**
 * One number and one letter for a condition check, from what the library measured. Our own scale: it follows how
 * collectors talk (55/45 is still top centring; the worst fault decides most of the grade) but it is not any
 * grading company's, and it only knows what one picture shows.
 */
export type Letter = 'S' | 'A' | 'B' | 'C' | 'D';
export type Part = 'centring' | 'edges' | 'dots';
/** The least score for each letter. */
export const LETTERS: [Letter, number][] = [['S', 95], ['A', 85], ['B', 70], ['C', 55], ['D', 0]];
const S = LETTERS[0]![1];
export const letterOf = (score: number): Letter => LETTERS.find(([, least]) => score >= least)![0];

export interface Grade {
  /** 0 to 100, or null when nothing could be scored. */
  score: number | null;
  letter: Letter | null;
  /** An S was held back to an A because something was not read, or only roughly: near perfect has to be seen, not assumed. */
  held: boolean;
  /** What was read, scored without that. */
  read: number | null;
  /** The figures behind it are a rough guide only. */
  rough: boolean;
  /** Null for a part the picture did not show well enough. */
  parts: Record<Part, number | null>;
}

/** Points along a line: how far off centre (points from 50) against the score. */
const CENTRING: [off: number, score: number][] = [[0, 100], [2, 99], [5, 95], [10, 85], [15, 74], [20, 63], [30, 42], [50, 10]];
export function centringScore(off: number): number {
  const i = CENTRING.findIndex(([o]) => off <= o);
  if (i <= 0) return i === 0 ? 100 : 10;
  const [a, sa] = CENTRING[i - 1]!, [b, sb] = CENTRING[i]!;
  return Math.round(sa + ((sb - sa) * (off - a)) / (b - a));
}

/** The worst part decides a little over half: one bad fault is not averaged away. */
const together = (scores: number[]) => Math.round(0.55 * Math.min(...scores) + (0.45 * scores.reduce((a, b) => a + b, 0)) / scores.length);

type Measured = Pick<ConditionReport, 'wear' | 'marks'> & { centering: Pick<ConditionReport['centering'], 'measurable' | 'leftRight' | 'topBottom' | 'trust'> };

export function gradeOf(r: Measured): Grade {
  // Scored on the figures as shown, so that a 55/45 on the screen is never less than its score.
  const off = r.centering.measurable ? [r.centering.leftRight, r.centering.topBottom].filter((v) => v !== null).map((v) => Math.abs(Math.round(v) - 50)) : [];
  const places = r.wear ? [...Object.values(r.wear.edges), ...Object.values(r.wear.corners)] : [];
  const count = (level: string) => places.filter((p) => p === level).length;
  const found = count('light') + count('heavy');
  const parts: Grade['parts'] = {
    centring: off.length ? centringScore(Math.max(...off)) : null,
    // Wear that was found counts however little could be read; "clean" needs at least half the places read.
    edges: places.length && (found || count('unclear') <= 4) ? Math.max(20, 100 - 7 * count('light') - 18 * count('heavy')) : null,
    // The same for dots: none found means little when most of the card lay under reflected light.
    dots: r.marks && (r.marks.dots.length || r.marks.read >= 0.6) ? (r.marks.dots.length ? Math.max(40, 98 - 5 * r.marks.dots.length) : 100) : null,
  };
  const scored = Object.values(parts).filter((p) => p !== null);
  const rough = parts.centring !== null && r.centering.trust === 'rough';
  const read = scored.length ? together(scored) : null, held = read !== null && read >= S && (scored.length < 3 || rough), score = held ? S - 1 : read;
  return { held, read, score, letter: score === null ? null : letterOf(score), rough, parts };
}

/**
 * Both sides as one card. Whitening and dots hide on a silver or white front and show on every back, so an S needs
 * both sides' centring and the back read in full, not the front's edges too. (And both sides that good: two A sides
 * never make an S.)
 */
export function wholeCard(front: Grade, back: Grade): { score: number; letter: Letter; rough: boolean } | null {
  if (front.score === null || back.score === null) return null;
  const seen = Math.min(front.read!, back.read!) >= S && !front.rough && !back.rough && front.parts.centring !== null && Object.values(back.parts).every((p) => p !== null);
  const score = Math.min(together([front.read!, back.read!]), seen ? 100 : S - 1);
  return { score, letter: letterOf(score), rough: front.rough || back.rough };
}

/** Which part one of the library's sentences is about, so each part can hold its own. */
export function partOf(sentence: string): Part | null {
  if (/white dots?\b|^Dots are|^Reflected light/i.test(sentence)) return 'dots';
  if (/whitening|^Could not be read \(/i.test(sentence)) return 'edges';
  if (/^(Centring|Measured against|The picture sits|Left to right|Top to bottom|No plain border|No border line|The border could|The card's own edge could not be told from the surface behind it, so)/.test(sentence)) return 'centring';
  return null;
}
