import { useEffect, useRef, useState, type PointerEvent as Press } from 'react';
import { centringWords, checkCondition, compareCondition, drawCondition, loadCardNet, warpQuad, type CardNet, type ConditionReport, type Rgba } from 'card-scanner';
import { goBack, useBackLayer } from './back.ts';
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
            </button>
          ))}
        </div>
      </div>
      {measuring ? (
        <Loader label={t.scan.measuring} />
      ) : missed ? (
        <p className="note note--bad" role="alert">
          {missed === 'no-card' ? t.scan.missed : t.scan.unreadable}
        </p>
      ) : shown ? (
        <Result report={shown.now} before={shown.before} />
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
 * One check: the straightened card with the border lines found on it (tap it for the close look), one line of
 * verdict and the centring as collectors write it. The rest is behind "More". These are our own rough figures
 * from one picture, not a grading company's.
 */
function Result({ report, before }: { report: Check; before: Check | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [close, setClose] = useState(false);
  useEffect(() => {
    if (canvas.current) drawCondition(canvas.current, report);
  }, [report]);
  const words = report.centering.measurable ? centringWords(report.centering) : null;
  const versus = before ? compareCondition(before, report, [t.scan.theOneBefore, t.scan.thisOne]) : null;
  const { grade } = report;
  // "Looks clean" is said of what was read: the centring alone on a front whose border hides whitening, the edges otherwise.
  const headline = /^looks clean$/i.test(grade.headline) ? (report.wear ? t.scan.edgesClean : t.scan.wellCentred) : t.scan.said(grade.headline);
  return (
    <div className="cond-result">
      {close && <CloseLook report={report} onClose={() => setClose(false)} />}
      <button className="cond-open" onClick={() => setClose(true)} aria-label={t.scan.openPicture}>
        <canvas ref={canvas} className="cond-pic" aria-hidden />
        <span className="cond-open-mark" aria-hidden>
          <Icon name="expand" />
        </span>
      </button>
      <div className="cond-words">
        <strong>{headline}</strong>
        {words ? (
          <dl className="cond-ratios">
            <div>
              <dt>{t.scan.leftRight}</dt>
              <dd className={words.leftRight ? '' : 'unread'}>{words.leftRight ?? t.scan.notRead}</dd>
            </div>
            <div>
              <dt>{t.scan.topBottom}</dt>
              <dd className={words.topBottom ? '' : 'unread'}>{words.topBottom ?? t.scan.notRead}</dd>
            </div>
          </dl>
        ) : (
          <p className="hint">{t.scan.said(report.centering.trustNote)}</p>
        )}
        {words && <p className="cond-trust">{t.scan.trust(t.scan.said(report.centering.trustNote), Math.max(1, Math.round(report.centering.plusMinus)))}</p>}
        <dl className="cond-found">
          <div>
            <dt>{t.scan.edges}</dt>
            <dd>{t.scan.edgeWords(edgeState(report))}</dd>
          </div>
          <div>
            <dt>{t.scan.dots}</dt>
            <dd>{report.marks ? t.scan.dotWords(report.marks.dots.length, report.marks.area) : t.scan.notRead}</dd>
          </div>
        </dl>
        {versus && (
          <p className="cond-versus">
            <small>{t.scan.compared}</small>
            {t.scan.said(versus.headline)}
          </p>
        )}
      </div>
      {/* What limits this reading is said outright, not kept behind "More". */}
      {report.notes.length > 0 && <p className="cond-note">{t.scan.said(report.notes[0]!)}</p>}
      <details className="cond-more">
        <summary>{t.scan.more}</summary>
        <ul>
          {grade.centering != null && <li>{t.scan.centringScore(grade.centering)}</li>}
          {grade.wear != null && <li>{t.scan.wearScore(grade.wear)}</li>}
          {[...grade.reasons, ...(versus?.reasons ?? []), ...report.notes.slice(1), report.surface.advice].map((line, i) => (
            <li key={i}>{t.scan.said(line)}</li>
          ))}
          <li>{t.scan.ownScale}</li>
        </ul>
      </details>
    </div>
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
