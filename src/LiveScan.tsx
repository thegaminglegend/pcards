import { useEffect, useRef, useState } from 'react';
import { drawOverlay } from 'card-scanner';
import { useCardScanner } from 'card-scanner/react';
import ScanWorker from 'card-scanner/worker?worker';
import type { ListName, SearchHit } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { ConditionCheck } from './ConditionCheck.tsx';
import { Hits } from './Hits.tsx';
import { t } from './i18n/index.ts';
import { Icon } from './Icon.tsx';
import { Loader } from './Loading.tsx';
import { TallyBar } from './Tally.tsx';

/**
 * The live scanner: the camera stays open and a card held in the frame is named on the phone
 * itself (the card-scanner library; nothing is sent anywhere and no photo is taken). Each card it
 * names joins the list underneath with the usual Wish list and Binder buttons, and it looks for
 * the next one by itself. When it can't decide between a few cards it asks which.
 */
export function LiveScan({ onClose, onChange, onChanged, onLook }: { onClose: () => void; onChange: (id: string, now: ListName | null) => void; onChanged: () => void; onLook: (id: string) => void }) {
  useBackLayer(onClose);
  const scan = useCardScanner({ indexUrl: '/api/card-index/', worker: () => new ScanWorker() });
  const canvas = useRef<HTMLCanvasElement>(null);
  const [found, setFound] = useState<SearchHit[]>([]);
  const [choice, setChoice] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState('');
  const last = useRef('');
  const { start, stop, resume, result, status, update, guide, videoRef } = scan;
  // Condition works from a picture the person takes, so the live camera is let go while it is open (the phone's
  // own camera could not open otherwise) and started again for scanning.
  const [checking, setChecking] = useState(false);
  const cards = async () => {
    setChecking(false);
    await start();
  };
  const condition = () => {
    stop();
    setChecking(true);
  };

  useEffect(() => {
    void start();
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The guide frame and the card's outline, drawn over the picture.
  useEffect(() => {
    if (canvas.current && videoRef.current && guide && !checking) drawOverlay(canvas.current, videoRef.current, guide, status === 'scanning' ? update : null);
  }, [update, guide, status, videoRef, checking]);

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
        {checking || status !== 'loading' ? (
          <div className="seg live-mode" role="group" aria-label={t.scan.modeLabel}>
            <button className={!checking ? 'on' : ''} aria-pressed={!checking} onClick={() => checking && void cards()}>
              {t.scan.scanMode}
            </button>
            <button className={checking ? 'on' : ''} aria-pressed={checking} onClick={() => !checking && condition()}>
              {t.scan.conditionMode}
            </button>
          </div>
        ) : (
          <span className="where">{t.scan.title}</span>
        )}
      </header>
      <div className="sheet-body live-body">
        {/* A tap asks the camera to focus again, where the browser lets a page ask. */}
        <div className="live-view" hidden={checking} onClick={() => void scan.refocus()} title={t.scan.refocus}>
          <video ref={videoRef} playsInline muted />
          <canvas ref={canvas} />
          {status === 'loading' && (
            <div className="live-cover">
              <Loader label={scan.progress > 0 && scan.progress < 1 ? t.scan.gettingList(Math.round(scan.progress * 100)) : t.scan.openingCamera} />
            </div>
          )}
          {!checking && status === 'scanning' && update && <p className="live-hint">{t.scan.hints[update.hint]}</p>}
          {!checking && status === 'found' && result?.kind === 'match' && <p className="live-hint live-hint--got">{t.scan.hints.done}</p>}
        </div>
        {!checking && (scan.error || error) && (
          <p className="note note--bad" role="alert">
            {scan.error ? t.scan.cantStart(scan.error) : error}
          </p>
        )}
        {checking && <ConditionCheck />}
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
      {!checking && <TallyBar onLists={(ids, now) => ids.forEach((id) => changed(id, now))} onChanged={onChanged} />}
    </div>
  );
}
