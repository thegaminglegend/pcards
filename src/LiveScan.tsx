import { useEffect, useRef, useState } from 'react';
import { centringWords, checkCondition, compareCondition, drawCondition, drawOverlay, type ConditionReport, type ScanUpdate } from 'card-scanner';
import { useCardScanner } from 'card-scanner/react';
import ScanWorker from 'card-scanner/worker?worker';
import type { ListName, SearchHit } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { Hits } from './Hits.tsx';
import { t } from './i18n/index.ts';
import { Icon } from './Icon.tsx';
import { Loader } from './Loading.tsx';
import { TallyBar } from './Tally.tsx';

/** A photo as plain pixels, its longer side 2,000 at most: plenty for a card and quick to measure. */
async function pixels(file: Blob) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * scale);
  c.height = Math.round(bitmap.height * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Measure a card in a photo. The library finds the card wherever it lies in the picture. */
function measure(pic: ImageData, side: 'front' | 'back'): ConditionReport | null {
  const kept = checkCondition(pic, { side });
  return kept && { ...kept, picture: new ImageData(new Uint8ClampedArray(kept.flat.data), kept.flat.width, kept.flat.height), card: null };
}

/** How many pictures a live condition check takes of the card before it gives its figures (the middle ones). */
const PICTURES = 5;
const TRUST = { good: 0, fair: 1, rough: 2 } as const;
/**
 * Whether a full-size photo's reading should replace the live pictures': it must give figures, be trusted at
 * least as far, and read every direction they read.
 */
function better(photo: ConditionReport, live: ConditionReport) {
  const p = photo.centering, l = live.centering;
  if (!p.measurable) return false;
  if (!l.measurable) return true;
  if ((l.leftRight !== null && p.leftRight === null) || (l.topBottom !== null && p.topBottom === null)) return false;
  return TRUST[p.trust] <= TRUST[l.trust];
}

/**
 * The live scanner: the camera stays open and a card held in the frame is named on the phone
 * itself (the card-scanner library; nothing is sent anywhere and no photo is taken). Each card it
 * names joins the list underneath with the usual Wish list and Binder buttons, and it looks for
 * the next one by itself. When it can't decide between a few cards it asks which.
 */
export function LiveScan({ onClose, onChange, onLook }: { onClose: () => void; onChange: (id: string, now: ListName | null) => void; onLook: (id: string) => void }) {
  useBackLayer(onClose);
  const scan = useCardScanner({ indexUrl: '/api/card-index/', worker: () => new ScanWorker() });
  const canvas = useRef<HTMLCanvasElement>(null);
  const [found, setFound] = useState<SearchHit[]>([]);
  const [choice, setChoice] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState('');
  const last = useRef('');
  const { start, stop, resume, result, status, update, guide, videoRef } = scan;
  // The condition check: the same camera, but it measures how a card is centred and how worn its back is. Nothing of it is kept.
  const checking = scan.mode === 'condition';
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [before, setBefore] = useState<ConditionReport | null>(null);
  // A photo measures better than a hand-held video frame (owner, 25 Dec), so Condition also takes one with the
  // phone's own camera. The live camera is let go first, or the phone's camera can't open, and comes back on the next live check.
  const [shot, setShot] = useState<ConditionReport | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [missed, setMissed] = useState(false);
  // Where a live check's result came from: the live pictures, a full-size photo the page took by itself, or "Take a picture".
  const [how, setHow] = useState<'live' | 'still' | 'photo'>('live');
  // After the live pictures, one full-size photo is tried where the browser can take it (several times the detail).
  const [sharpening, setSharpening] = useState(false);
  const asleep = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const report = shot ?? (sharpening ? null : scan.condition);
  const wake = async () => {
    if (!asleep.current) return;
    asleep.current = false;
    setResting(false);
    await start();
  };
  const [resting, setResting] = useState(false);
  const check = async (which: 'front' | 'back', keep: ConditionReport | null) => {
    setSide(which);
    setBefore(keep && keep.side === which ? keep : null);
    setShot(null);
    setMissed(false);
    setSharpening(false);
    setHow('live');
    await wake();
    scan.checkCondition(which, null, PICTURES);
  };
  const cards = async () => {
    setBefore(null);
    setShot(null);
    setMissed(false);
    setSharpening(false);
    await wake();
    scan.scanCards();
  };
  const photograph = () => {
    asleep.current = true;
    setResting(true);
    stop();
    file.current?.click();
  };
  const taken = async (picked: File | undefined) => {
    if (!picked) {
      if (!shot && !missed) void check(side, before);
      return;
    }
    setMeasuring(true);
    setMissed(false);
    try {
      const pic = await pixels(picked);
      await new Promise((done) => setTimeout(done, 30)); // let "Measuring" show before the arithmetic
      const made = measure(pic, side);
      if (made) {
        if (report?.side === side) setBefore(report);
        setHow('photo');
        setShot(made);
      } else {
        setShot(null);
        setMissed(true);
      }
    } catch {
      setShot(null);
      setMissed(true);
    } finally {
      setMeasuring(false);
    }
  };
  // Backing out of the phone's camera without a picture.
  useEffect(() => {
    const input = file.current;
    if (!input) return;
    const cancelled = () => void taken(undefined);
    input.addEventListener('cancel', cancelled);
    return () => input.removeEventListener('cancel', cancelled);
  });

  // The live pictures are in: try one full-size photo of the same card, and keep whichever reads better.
  const live = scan.condition;
  const { takePhoto } = scan;
  useEffect(() => {
    if (!live) return;
    let gone = false;
    setSharpening(true);
    void (async () => {
      try {
        const still = await takePhoto();
        if (!still || gone) return;
        const made = measure(await pixels(still), live.side);
        if (!gone && made && better(made, live)) {
          setHow('still');
          setShot(made);
        }
      } catch {
        // No photo, or one that could not be read: the live pictures stand.
      } finally {
        if (!gone) setSharpening(false);
      }
    })();
    return () => void (gone = true);
  }, [live, takePhoto]);

  useEffect(() => {
    void start();
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The guide frame and the card's outline, drawn over the picture.
  useEffect(() => {
    if (canvas.current && videoRef.current && guide) drawOverlay(canvas.current, videoRef.current, guide, checking ? (report ? null : (scan.conditionUpdate as unknown as ScanUpdate | null)) : status === 'scanning' ? update : null);
  }, [update, guide, status, videoRef, checking, scan.conditionUpdate, scan.condition, report]);

  // A named card joins the list; the same card still in view isn't added twice.
  useEffect(() => {
    if (!result) return;
    let gone = false;
    const again = (after: number) => window.setTimeout(() => !gone && resume(), after);
    if (result.kind === 'match') {
      const id = result.card.id;
      if (id === last.current) {
        const timer = again(1500);
        return () => (gone = true, clearTimeout(timer));
      }
      last.current = id;
      navigator.vibrate?.(30);
      api
        .hits([id])
        .then((hits) => !gone && setFound((all) => [...hits, ...all.filter((h) => h.id !== id)]))
        .catch((err: Error) => setError(err.message));
      const timer = again(1200);
      return () => (gone = true, clearTimeout(timer));
    }
    api
      .hits(result.cards.map((c) => c.id))
      .then((hits) => !gone && setChoice(hits))
      .catch((err: Error) => setError(err.message));
    return () => void (gone = true);
  }, [result, resume]);

  const changed = (id: string, now: ListName | null) => {
    setFound((all) => all.map((h) => (h.id === id ? { ...h, list: now } : h)));
    setChoice((all) => all && all.map((h) => (h.id === id ? { ...h, list: now } : h)));
    onChange(id, now);
  };
  const next = () => {
    if (choice) setFound((all) => [...choice.filter((h) => h.list), ...all.filter((h) => !choice.some((c) => c.id === h.id))]);
    setChoice(null);
    last.current = '';
    resume();
  };

  return (
    <div className="sheet live" role="dialog" aria-modal="true" aria-label={t.scan.title}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.back}
        </button>
        {status !== 'loading' && !scan.error ? (
          <div className="seg live-mode" role="group" aria-label={t.scan.modeLabel}>
            <button className={!checking ? 'on' : ''} aria-pressed={!checking} onClick={() => void cards()}>
              {t.scan.scanMode}
            </button>
            <button className={checking ? 'on' : ''} aria-pressed={checking} onClick={() => !checking && void check(side, null)}>
              {t.scan.conditionMode}
            </button>
          </div>
        ) : (
          <span className="where">{t.scan.title}</span>
        )}
      </header>
      <div className="sheet-body live-body">
        {/* A tap asks the camera to focus again, where the browser lets a page ask. */}
        <div className="live-view" hidden={resting} onClick={() => void scan.refocus()} title={t.scan.refocus}>
          <video ref={videoRef} playsInline muted />
          <canvas ref={canvas} />
          {status === 'loading' && (
            <div className="live-cover">
              <Loader label={scan.progress > 0 && scan.progress < 1 ? t.scan.gettingList(Math.round(scan.progress * 100)) : t.scan.openingCamera} />
            </div>
          )}
          {!checking && status === 'scanning' && update && <p className="live-hint">{t.scan.hints[update.hint]}</p>}
          {!checking && status === 'found' && result?.kind === 'match' && <p className="live-hint live-hint--got">{t.scan.hints.done}</p>}
          {checking && !report && !sharpening && (
            <p className="live-hint">
              {scan.conditionUpdate?.hint === 'measuring' && scan.conditionUpdate.of > 1
                ? t.scan.pictureOf(Math.min(scan.conditionUpdate.shot + 1, scan.conditionUpdate.of), scan.conditionUpdate.of)
                : t.scan.conditionHints[scan.conditionUpdate?.hint ?? 'show-card']}
            </p>
          )}
        </div>
        {(scan.error || error) && (
          <p className="note note--bad" role="alert">
            {scan.error ? t.scan.cantStart(scan.error) : error}
          </p>
        )}
        {checking && (
          <section className="cond">
            <div className="scan-head">
              <div className="seg" role="group" aria-label={t.scan.sideLabel}>
                <button className={side === 'front' ? 'on' : ''} aria-pressed={side === 'front'} onClick={() => void check('front', null)}>
                  {t.scan.sideFront}
                </button>
                <button className={side === 'back' ? 'on' : ''} aria-pressed={side === 'back'} onClick={() => void check('back', null)}>
                  {t.scan.sideBack}
                </button>
              </div>
              <button className="btn btn--primary" onClick={photograph} disabled={measuring}>
                <Icon name="camera" /> {t.scan.takePicture}
              </button>
              <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (void taken(e.target.files?.[0]), (e.target.value = ''))} />
            </div>
            {measuring || sharpening ? (
              <Loader label={t.scan.measuring} />
            ) : resting && !shot && !missed ? (
              <p className="hint">{t.scan.restingHint}</p>
            ) : report ? (
              <Condition report={report} before={before} how={shot ? how : 'live'} />
            ) : missed ? (
              <p className="note note--bad" role="alert">
                {t.scan.missed}
              </p>
            ) : (
              <>
                <Checks checks={scan.conditionUpdate?.checks} shot={scan.conditionUpdate?.shot ?? 0} of={PICTURES} />
                <p className="hint">{t.scan.advice(side, PICTURES)}</p>
              </>
            )}
            {(report || missed || resting) && !measuring && !sharpening && (
              <button className="btn" onClick={() => void check(side, report)}>
                {report && !(resting && !shot) ? t.scan.checkAnother : t.scan.backToLive}
              </button>
            )}
          </section>
        )}
        {!checking && choice && (
          <section className="live-choice">
            <div className="scan-head">
              <h2>{choice.length === 1 ? t.scan.isItThis : result?.kind === 'pick' && result.reason === 'same-artwork' ? t.scan.whichPrinting : t.scan.whichOne}</h2>
              <button className="btn" onClick={next}>
                {choice.some((h) => h.list) ? t.scan.nextCard : t.scan.noneOfThese}
              </button>
            </div>
            <Hits hits={choice} onChange={changed} onLook={onLook} priced compact />
          </section>
        )}
        {!checking && found.length > 0 && (
          <section>
            <div className="scan-head">
              <h2>{t.scan.scanned(found.length)}</h2>
            </div>
            <Hits hits={found} onChange={changed} onLook={onLook} priced compact />
          </section>
        )}
        {!checking && found.length === 0 && !choice && status !== 'loading' && !scan.error && <p className="hint">{t.scan.privacy}</p>}
      </div>
      {/* The price check belongs to scanning; over a condition check it only covered the result. */}
      {!checking && <TallyBar />}
    </div>
  );
}

/**
 * What a picture needs before it is taken, ticked off as the person lines the phone up over the card on the
 * table: a tick where it is right, a plain dot where it is not yet (or cannot be told yet).
 */
function Checks({ checks, shot, of }: { checks: NonNullable<ReturnType<typeof useCardScanner>['conditionUpdate']>['checks']; shot: number; of: number }) {
  const all = ['whole', 'flat', 'still', 'sharp', 'light'] as const;
  return (
    <ul className="cond-checks" aria-label={t.scan.checksLabel}>
      {all.map((k) => (
        <li key={k} className={checks?.[k] ? 'ok' : ''}>
          {checks?.[k] ? <Icon name="check" /> : <i aria-hidden />}
          {t.scan.checks[k]}
        </li>
      ))}
      {shot > 0 && <li className="cond-count">{t.scan.pictureOf(Math.min(shot + 1, of), of)}</li>}
    </ul>
  );
}

/**
 * One condition check: the straightened card with the border lines found on it, one line of verdict
 * and the centring as collectors write it. The rest is behind "More". These are our own rough
 * figures from one camera picture, not a grading company's.
 */
function Condition({ report, before, how }: { report: ConditionReport; before: ConditionReport | null; how: 'live' | 'still' | 'photo' }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawCondition(canvas.current, report);
  }, [report]);
  const words = report.centering.measurable ? centringWords(report.centering) : null;
  const versus = before ? compareCondition(before, report, [t.scan.theOneBefore, t.scan.thisOne]) : null;
  const { grade } = report;
  // The front is measured for centring only, so a clean front is called well centred, not clean.
  // The back is read for centring and whitening at the edges, never for scratches, so its clean verdict names the edges.
  const headline = /^looks clean/i.test(grade.headline) ? (report.side === 'front' ? t.scan.wellCentred : t.scan.edgesClean) : t.scan.said(grade.headline);
  return (
    <div className="cond-result">
      <canvas ref={canvas} className="cond-pic" aria-hidden />
      <div className="cond-words">
        <small className="cond-how">{t.scan.from(report.side, how, report.shots?.taken ?? 1)}</small>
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
        {versus && (
          <p className="cond-versus">
            <small>{t.scan.compared}</small>
            {t.scan.said(versus.headline)}
          </p>
        )}
      </div>
      {/* What limits this reading is said outright, not kept behind "More". */}
      {report.notes.length > 0 && <p className="cond-note">{t.scan.said(report.notes[0]!)}</p>}
      {/* The detail takes the full width under the picture, not a narrow column beside it. */}
      <details className="cond-more">
          <summary>{t.scan.more}</summary>
          <ul>
            {grade.centering != null && <li>{t.scan.centringScore(grade.centering)}</li>}
            {grade.wear != null && <li>{t.scan.wearScore(grade.wear)}</li>}
            {grade.reasons.map((r) => (
              <li key={r}>{t.scan.said(r)}</li>
            ))}
            {versus?.reasons.map((r) => (
              <li key={`v${r}`}>{t.scan.said(r)}</li>
            ))}
            {report.notes.slice(1).map((n) => (
              <li key={`n${n}`}>{t.scan.said(n)}</li>
            ))}
            <li>{t.scan.said(report.surface.advice)}</li>
            <li>{t.scan.ownScale}</li>
          </ul>
      </details>
    </div>
  );
}
