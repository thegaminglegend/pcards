import { useEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react';
import { centringWords, checkCondition, compareCondition, drawCondition, loadCardNet, warpQuad, type CardNet, type ConditionReport, type Rgba } from 'card-scanner';
import { goBack, useBackLayer } from './back.ts';
import { gradeOf, LETTERS, letterOf, partOf, wholeCard, type Grade, type Letter, type Part } from './grade.ts';
import { t } from './i18n/index.ts';
import { Icon } from './Icon.tsx';
import { Loader } from './Loading.tsx';

type Side = 'front' | 'back';
/** A check, with a larger straightened copy of the card out of the same photo for the close look. */
type Check = ConditionReport & { large: ImageData };

/** A picture as plain pixels, its longer side `most` at most. */
async function pixels(file: Blob, most: number) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * scale);
  c.height = Math.round(bitmap.height * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** The library's learned card finder, fetched once when first wanted. Null where its file is not on the server. */
let finderNet: Promise<CardNet | null> | null = null;
const cardFinder = () => (finderNet ??= loadCardNet('/api/card-index/finder.bin'));

/** A clean card back, to hold a photographed one against when looking for white dots. Null if it won't load. */
let cleanBack: Promise<Rgba | null> | null = null;
const back = () =>
  (cleanBack ??= fetch('/card-back.jpg')
    .then(async (r) => (r.ok ? pixels(await r.blob(), 1100) : null))
    .catch(() => null));

const LARGE = { width: 1200, height: 1680 };
/** Measure a card in a photo: nothing leaves the device. Null when there is no card in it. */
async function measure(file: Blob, side: Side): Promise<Check | null> {
  // Phone photos are 12 megapixels and up; 2,400 on the long side keeps the card's own detail and stays quick.
  const pic = await pixels(file, 2400);
  const [finder, clean] = await Promise.all([cardFinder(), side === 'back' ? back() : null]);
  const kept = checkCondition(pic, { side, finder: finder?.finder(), clean });
  if (!kept) return null;
  const picture = new ImageData(new Uint8ClampedArray(kept.flat.data), kept.flat.width, kept.flat.height);
  const big = warpQuad(pic, kept.quad, LARGE.width, LARGE.height);
  return { ...kept, picture, card: null, large: big ? new ImageData(new Uint8ClampedArray(big.data), big.width, big.height) : picture };
}

/**
 * The condition check: from a picture the person takes (or already has), never from the live camera. The owner
 * found holding still for the live one more work than taking a picture, and it measured worse (28 Dec 2026).
 * Each side keeps its own last result, so front and back can both be looked at. Nothing is stored.
 */
export function ConditionCheck() {
  const [side, setSide] = useState<Side>('front');
  const [checks, setChecks] = useState<Partial<Record<Side, { now: Check; before: Check | null }>>>({});
  const [measuring, setMeasuring] = useState(false);
  const [missed, setMissed] = useState<'no-card' | 'unreadable' | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const shown = checks[side];
  const grades = { front: checks.front && gradeOf(checks.front.now), back: checks.back && gradeOf(checks.back.now) };
  const card = grades.front && grades.back ? wholeCard(grades.front, grades.back) : null;

  // Fetched ahead, so the first picture isn't kept waiting for them.
  useEffect(() => void (cardFinder(), back()), []);

  const taken = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    setMeasuring(true);
    setMissed(null);
    try {
      await new Promise((done) => setTimeout(done, 30)); // let "Measuring" show before the arithmetic
      const now = await measure(file, side);
      if (now) setChecks((all) => ({ ...all, [side]: { now, before: all[side]?.now ?? null } }));
      else setMissed('no-card');
    } catch (err) {
      console.error('condition check', err);
      setMissed('unreadable');
    } finally {
      input.value = '';
      setMeasuring(false);
    }
  };
  const pick = (which: Side) => {
    setSide(which);
    setMissed(null);
  };

  return (
    <section className="cond">
      <div className="scan-head">
        <div className="seg" role="group" aria-label={t.scan.sideLabel}>
          {(['front', 'back'] as const).map((s) => (
            <button key={s} className={side === s ? 'on' : ''} aria-pressed={side === s} disabled={measuring} onClick={() => pick(s)}>
              {s === 'front' ? t.scan.sideFront : t.scan.sideBack}
              {grades[s]?.letter && <b className={`grade-ink grade-ink--${grades[s]!.letter}`}>{grades[s]!.letter}</b>}
            </button>
          ))}
        </div>
        {/* Both sides checked: the card as a whole, on one line. */}
        {card && !measuring && (
          <p className="cond-whole">
            {t.scan.wholeCard} <b className={`grade-ink grade-ink--${card.letter}`}>{card.letter}</b> <span>{card.rough ? t.scan.about(card.score) : card.score}</span>
          </p>
        )}
      </div>
      {measuring ? (
        <Loader label={t.scan.measuring} />
      ) : missed ? (
        <p className="note note--bad" role="alert">
          {missed === 'no-card' ? t.scan.missed : t.scan.unreadable}
        </p>
      ) : shown ? (
        <Result report={shown.now} grade={grades[side]!} before={shown.before} />
      ) : (
        <div className="cond-how-to">
          <h2>{t.scan.howToTitle(side)}</h2>
          <ul>
            {t.scan.howTo.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="hint">{t.scan.looksFor(side)}</p>
        </div>
      )}
      <div className="cond-take">
        <button className="btn btn--primary" onClick={() => camera.current?.click()} disabled={measuring}>
          <Icon name="camera" /> {shown || missed ? t.scan.takeAnother : t.scan.takePicture}
        </button>
        <button className="btn" onClick={() => album.current?.click()} disabled={measuring}>
          {t.scan.choosePicture}
        </button>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void taken(e.target)} />
        <input ref={album} type="file" accept="image/*" hidden onChange={(e) => void taken(e.target)} />
      </div>
    </section>
  );
}

/**
 * One check. At a glance: the card (tap it for the close look), one letter and its score out of 100. Under it the
 * three things that make the score, each a row with its own figure and bar that opens to the reasons. The scale
 * is ours (grade.ts), from one picture; it says so where the letters are explained.
 */
function Result({ report, grade, before }: { report: Check; grade: Grade; before: Check | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [close, setClose] = useState(false);
  useEffect(() => {
    if (canvas.current) drawCondition(canvas.current, report);
  }, [report]);
  const words = report.centering.measurable ? centringWords(report.centering) : null;
  const versus = before ? compareCondition(before, report, [t.scan.theOneBefore, t.scan.thisOne]) : null;
  const scored = (Object.entries(grade.parts) as [Part, number | null][]).filter(([, v]) => v !== null) as [Part, number][];
  const weakest = [...scored].sort((a, b) => a[1] - b[1])[0];
  const reasons = (part: Part | null) => [...report.grade.reasons, ...report.notes].filter((line) => partOf(line) === part);
  const figures: Record<Part, string> = {
    centring: words ? [words.leftRight, words.topBottom].filter(Boolean).join(' · ') : t.scan.notRead,
    edges: edgeState(report) === 'unread' && report.side === 'back' ? t.scan.notRead : t.scan.edgeWords(edgeState(report)),
    dots: report.marks ? t.scan.dotWords(report.marks.dots.length, report.marks.area) : t.scan.notRead,
  };
  const about = [...reasons(null), report.surface.advice];
  return (
    <div className="cond-result">
      {close && <CloseLook report={report} onClose={() => setClose(false)} />}
      <div className="cond-top">
        <button className="cond-open" onClick={() => setClose(true)} aria-label={t.scan.openPicture}>
          <canvas ref={canvas} className="cond-pic" aria-hidden />
          <span className="cond-open-mark" aria-hidden>
            <Icon name="expand" />
          </span>
        </button>
        {grade.letter ? (
          <div className="cond-grade">
            <p className="cond-letter" aria-label={t.scan.gradeLabel(grade.letter, grade.score!)}>
              <b className={`grade-ink grade-ink--${grade.letter}`}>{grade.letter}</b>
              <span>
                <strong>{grade.rough ? t.scan.about(grade.score!) : grade.score}</strong> / 100
              </span>
            </p>
            <p className="cond-verdict">{t.scan.letterWords(grade.letter)}</p>
            <p className="hint">{weakest && weakest[1] < 95 ? t.scan.weakest(t.scan.parts[weakest[0]]) : grade.held && scored.length < 3 ? t.scan.needsAll : scored.length < 3 ? t.scan.fromParts(scored.length) : t.scan.nothingFound}</p>
            {grade.rough && <p className="cond-rough">{t.scan.roughScore}</p>}
          </div>
        ) : (
          <div className="cond-grade">
            <p className="cond-verdict">{t.scan.noScore}</p>
            <p className="hint">{t.scan.said(report.centering.trustNote)}</p>
          </div>
        )}
      </div>
      <div className="cond-parts">
        {(['centring', 'edges', 'dots'] as const).map((part) => (
          <PartRow key={part} name={t.scan.parts[part]} figure={figures[part]} score={grade.parts[part]}>
            {part === 'centring' && words && (
              <p>
                {t.scan.leftRight} <b>{words.leftRight ?? t.scan.notRead}</b> · {t.scan.topBottom} <b>{words.topBottom ?? t.scan.notRead}</b> · {t.scan.trust(t.scan.said(report.centering.trustNote), Math.max(1, Math.round(report.centering.plusMinus)))}
              </p>
            )}
            {part === 'centring' && <p>{t.scan.centringMeans}</p>}
            {reasons(part).map((line) => (
              <p key={line}>{t.scan.said(line)}</p>
            ))}
            {part === 'dots' && !report.marks && <p>{t.scan.dotsUnread(report.side)}</p>}
          </PartRow>
        ))}
        {versus && (
          <details className="cond-row">
            <summary>
              <span className="cond-row-name">{t.scan.compared}</span>
              <span className="cond-row-figure">{t.scan.said(versus.headline)}</span>
            </summary>
            <div className="cond-row-more">
              {versus.reasons.map((line) => (
                <p key={line}>{t.scan.said(line)}</p>
              ))}
            </div>
          </details>
        )}
        <details className="cond-row">
          <summary>
            <span className="cond-row-name">{t.scan.aboutScore}</span>
          </summary>
          <div className="cond-row-more">
            <ul className="cond-scale">
              {LETTERS.map(([letter, least]) => (
                <li key={letter} className={letter === grade.letter ? 'on' : ''}>
                  <b className={`grade-ink grade-ink--${letter}`}>{letter}</b> <span>{least ? `${least}+` : t.scan.below(LETTERS[LETTERS.length - 2]![1])}</span> {t.scan.letterWords(letter)}
                </li>
              ))}
            </ul>
            <p>{t.scan.ownScale}</p>
            {about.map((line) => (
              <p key={line}>{t.scan.said(line)}</p>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}

/** One of the three things scored: its name, what was found, a bar and its score; opens to the reasons. */
function PartRow({ name, figure, score, children }: { name: string; figure: string; score: number | null; children: ReactNode }) {
  const letter: Letter | null = score === null ? null : letterOf(score);
  return (
    <details className="cond-row">
      <summary>
        <span className="cond-row-name">{name}</span>
        <span className="cond-row-score">{score ?? '–'}</span>
        <span className="cond-row-figure">{figure}</span>
        <span className={`cond-bar ${letter ? `grade-ink--${letter}` : ''}`} aria-hidden>
          {score !== null && <i style={{ width: `${score}%` }} />}
        </span>
      </summary>
      <div className="cond-row-more">{children}</div>
    </details>
  );
}

/** The edges and corners in one word: the worst that was found, or how much could be read. */
function edgeState(r: ConditionReport): 'unread' | 'clean' | 'partly' | 'light' | 'heavy' {
  if (!r.wear) return 'unread';
  const all = [...Object.values(r.wear.edges), ...Object.values(r.wear.corners)];
  if (all.includes('heavy')) return 'heavy';
  if (all.includes('light')) return 'light';
  const unread = all.filter((l) => l === 'unclear').length;
  return unread === all.length ? 'unread' : unread ? 'partly' : 'clean';
}

/**
 * The examined picture on its own, as large as the screen: the lines it measured from and rings round what it
 * found, drawn over a sharper copy of the card. Pinch, wheel or double tap to zoom, drag to move, and the lines
 * can be switched off to see what is under them.
 */
function CloseLook({ report, onClose }: { report: Check; onClose: () => void }) {
  useBackLayer(onClose);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [marked, setMarked] = useState(true);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const lastTap = useRef({ at: 0, x: 0, y: 0 });
  useEffect(() => {
    const c = canvas.current!;
    c.width = report.large.width;
    c.height = report.large.height;
    c.getContext('2d')!.putImageData(report.large, 0, 0);
  }, [report]);

  /** Zoom by `by` about a point of the screen, and keep the card from being dragged out of sight. */
  const move = (by: number, at: { x: number; y: number }, dx = 0, dy = 0) => {
    const box = frame.current!.getBoundingClientRect();
    const cx = at.x - box.left - box.width / 2, cy = at.y - box.top - box.height / 2;
    setView((v) => {
      const k = Math.min(8, Math.max(1, v.k * by)), f = k / v.k;
      const mx = (box.width * (k - 1)) / 2, my = (box.height * (k - 1)) / 2;
      return { k, x: Math.min(mx, Math.max(-mx, cx - (cx - v.x) * f + dx)), y: Math.min(my, Math.max(-my, cy - (cy - v.y) * f + dy)) };
    });
  };
  // The wheel must be listened to by hand: React's own listener can't stop the page behind from scrolling.
  useEffect(() => {
    const el = frame.current!;
    const wheel = (e: WheelEvent) => (e.preventDefault(), move(Math.exp(-e.deltaY * 0.0022), { x: e.clientX, y: e.clientY }));
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const down = (e: Press) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size > 1) return void (lastTap.current.at = 0);
    const l = lastTap.current;
    if (e.timeStamp - l.at < 320 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 30) {
      move(view.k > 1.2 ? 0.01 : 3, { x: e.clientX, y: e.clientY });
      lastTap.current.at = 0;
    } else lastTap.current = { at: e.timeStamp, x: e.clientX, y: e.clientY };
  };
  const drag = (e: Press) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, now);
    if (other) {
      const before = Math.hypot(was.x - other.x, was.y - other.y) || 1;
      move(Math.hypot(now.x - other.x, now.y - other.y) / before, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }, (now.x - was.x) / 2, (now.y - was.y) / 2);
    } else move(1, now, now.x - was.x, now.y - was.y);
  };
  const up = (e: Press) => void fingers.current.delete(e.pointerId);

  const { width: W, height: H } = report.flat;
  const { leftRight, topBottom, measurable, trust } = report.centering;
  const lines = !measurable ? [] : [...(leftRight === null ? [] : [report.inner.left, report.inner.right].map((x) => [x!, 0, x!, H])), ...(topBottom === null ? [] : [report.inner.top, report.inner.bottom].map((y) => [0, y!, W, y!]))];
  const dots = report.marks?.dots ?? [];
  const worn = report.wear?.spots ?? [];
  return (
    <div className="fullcard closelook" role="dialog" aria-modal="true" aria-label={t.scan.closeLook} onClick={(e) => e.target === e.currentTarget && goBack()}>
      <div ref={frame} className="closelook-frame" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up}>
        <div className="closelook-card" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          <canvas ref={canvas} />
          {marked && (
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
              {lines.map(([x1, y1, x2, y2], i) => (
                <line key={i} className={`border ${trust === 'rough' ? 'rough' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2} />
              ))}
              {worn.map((s, i) => (
                <rect key={i} className="wear" x={s.x + 1} y={s.y + 1} width={s.width - 2} height={s.height - 2} />
              ))}
              {dots.map((s, i) => (
                <circle key={i} className="wear" cx={s.x + s.width / 2} cy={s.y + s.height / 2} r={Math.max(s.width, s.height) / 2 + 8} />
              ))}
            </svg>
          )}
        </div>
      </div>
      <div className="closelook-foot">
        <p>
          {marked && lines.length > 0 && <span className={`key ${trust === 'rough' ? 'key--rough' : ''}`}>{t.scan.keyBorder}</span>}
          {marked && worn.length + dots.length > 0 && <span className="key key--wear">{t.scan.keyWear}</span>}
          <span>{t.scan.zoomHint}</span>
        </p>
        <button className="btn" aria-pressed={marked} onClick={() => setMarked((m) => !m)}>
          {marked ? t.scan.hideLines : t.scan.showLines}
        </button>
      </div>
      <button className="btn btn--icon fullcard-close" onClick={goBack} aria-label={t.detail.closeFull}>
        <Icon name="close" />
      </button>
    </div>
  );
}
