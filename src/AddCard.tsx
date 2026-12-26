import { Loader, Placeholders } from './Loading.tsx';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { setCount, SetLogo } from './SetLogo.tsx';
import { Icon } from './Icon.tsx';
import type { CardSet, ListName, ScanResult, SearchHit, Series } from '../shared/types.ts';
import { api } from './api.ts';
import { useSession } from './me.ts';
import { goBack, useBackLayer } from './back.ts';
import { Detail } from './Detail.tsx';
import { Hits } from './Hits.tsx';
import { LiveScan } from './LiveScan.tsx';
import { TallyBar, useTally } from './Tally.tsx';
import { SearchBox } from './SearchBox.tsx';
import { ToTop } from './ToTop.tsx';
import { t } from './i18n/index.ts';

/**
 * Find cards to add. Type a name (English or Chinese, with a card number if you know it), or leave
 * the box empty and walk through the expansions by their logos. Either way the cards can be narrowed
 * to illustration rares and the other high rarities.
 */
/** A phone photo is far bigger than the reader needs: shrink it to 3200 px on its long side, upright, as a JPEG. */
async function shrink(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 3200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t.find.cantPrepare))), 'image/jpeg', 0.88));
}

/** While a set is open it has its own step back: Back returns to the expansions, not out of the add screen. */
function SetLayer({ onBack }: { onBack: () => void }) {
  useBackLayer(onBack);
  return null;
}

/** The camera button: on a phone it opens the camera, elsewhere a file picker. */
export function ScanButton({ onPhoto, label, icon = 'camera' }: { onPhoto: (file: File) => void; label?: string; icon?: 'camera' | 'pages' }) {
  return (
    <label className="btn scan-btn">
      <Icon name={icon} />
      <span className="scan-word">{label ?? t.find.scan}</span>
      <input
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onPhoto(file);
        }}
      />
    </label>
  );
}

export function AddCard({ list, photo, startLive = false, onClose, onChanged }: { list: ListName; photo?: File | null; startLive?: boolean; onClose: () => void; onChanged: () => void }) {
  const [q, setQ] = useState('');
  // Illustration rares and the other high rarities are what the owners mostly look for, so that's the starting choice.
  const [fancy, setFancy] = useState(() => localStorage.getItem('searchFancy') !== '0');
  const [series, setSeries] = useState<Series[] | null>(null);
  const [set, setSet] = useState<CardSet | null>(null);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  // The live scanner is offered once the server has its card index.
  const [live, setLive] = useState(startLive);
  const { photoScan, liveScan } = useSession().session;
  const liveReady = !!liveScan && !!navigator.mediaDevices?.getUserMedia;
  const [error, setError] = useState('');
  // The expansions list keeps its place: wherever it was scrolled to is where it is again after
  // looking into a set, searching or scanning. Anything else that takes its place starts at the top.
  const body = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const onList = useRef(true);
  /** Notes the list's place right now, before something replaces it (scroll events alone can lag a tap). */
  const keepPlace = () => {
    if (onList.current && body.current) listScroll.current = body.current.scrollTop;
  };
  // A found card opened for a closer look, over this screen.
  const [look, setLook] = useState<string | null>(null);
  // Until the first card is on the price check, the hint line also says what the tag on each card does.
  const pile = useTally();
  useBackLayer(onClose);
  // The scanner: the photo last taken, what it turned up, and whether a read is under way.
  const [shot, setShot] = useState<Blob | null>(null);
  const [scanned, setScanned] = useState<(ScanResult & { deep: boolean }) | null>(null);
  const [reading, setReading] = useState<'' | 'quick' | 'deep'>('');
  // The careful reader (and so the binder page, which uses it) belongs to the site owner's collection only.
  const careful = useSession().session.careful;

  /** Reads a photo. A single card goes to the quick reader, and to the slower one by itself if that finds nothing; a binder page goes to both at once. */
  const read = useCallback(async (picture: Blob, how: 'quick' | 'deep' | 'page') => {
    setReading(how === 'quick' ? 'quick' : 'deep');
    setError('');
    try {
      let result = await api.scan(picture, how);
      let deep = how !== 'quick';
      if (how === 'quick' && careful && result.found.length === 0) {
        setReading('deep');
        const slower = await api.scan(picture, 'deep').catch(() => null);
        if (slower && (slower.found.length > 0 || result.maybe.length === 0)) result = slower;
        deep = true;
      }
      setScanned({ ...result, deep });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading('');
    }
  }, [careful]);
  const onPhoto = useCallback(
    async (file: Blob, page = false) => {
      keepPlace();
      setQ('');
      setSet(null);
      setScanned(null);
      try {
        const small = await shrink(file);
        setShot(small);
        await read(small, page && careful ? 'page' : 'quick');
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [read],
  );
  useEffect(() => {
    if (photo) void onPhoto(photo);
  }, [photo, onPhoto]);
  const addAll = async () => {
    const todo = scanned?.found.filter((h) => !h.list) ?? [];
    setReading('quick');
    try {
      await Promise.all(todo.map((h) => api.add(h.id, list)));
      setScanned((s) => s && { ...s, found: s.found.map((h) => (h.list ? h : { ...h, list })) });
      changed.current = true;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading('');
    }
  };

  const searching = q.trim().replace(/\d+/g, '').trim().length >= (/[㐀-鿿]/.test(q) ? 1 : 2);

  useEffect(() => localStorage.setItem('searchFancy', fancy ? '1' : '0'), [fancy]);
  useEffect(() => {
    api
      .sets()
      .then(setSeries)
      .catch((e: Error) => setError(e.message));
  }, []);
  // The cards to show: what was typed, or the picked expansion.
  useEffect(() => {
    if (!searching && !set) {
      setHits(null);
      return;
    }
    // Opening a set starts clean; while typing a search, the last results stay until the new ones come.
    if (!searching) setHits(null);
    const stop = new AbortController();
    const wait = setTimeout(
      () => {
        setBusy(true);
        setError('');
        (searching ? api.search(q, fancy, stop.signal) : api.setCards(set!.id, fancy, stop.signal))
          .then(setHits)
          .catch((e: Error) => e.name !== 'AbortError' && setError(e.message))
          .finally(() => !stop.signal.aborted && setBusy(false));
      },
      searching ? 300 : 0,
    );
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [q, fancy, set, searching]);

  const showingList = !searching && !set && !scanned && !reading && !!series;
  useLayoutEffect(() => {
    onList.current = showingList;
    if (body.current) body.current.scrollTop = showingList ? listScroll.current : 0;
  }, [showingList, set]);

  const onChange = (id: string, now: ListName | null) => {
    const mark = (all: SearchHit[]) => all.map((h) => (h.id === id ? { ...h, list: now } : h));
    setHits((all) => (all ? mark(all) : null));
    setScanned((s) => s && { ...s, found: mark(s.found), maybe: mark(s.maybe) });
    changed.current = true;
  };
  // The lists behind this screen are read again once, when it closes, not after every tap.
  const changed = useRef(false);
  useEffect(
    () => () => {
      if (changed.current) setTimeout(onChanged, 400);
    },
    [onChanged],
  );

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={t.find.addTo[list]}>
      <header className="sheet-bar sheet-bar--search">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.back}
        </button>
        <SearchBox
          value={q}
          onChange={(v) => {
            keepPlace();
            setQ(v);
          }}
          placeholder={t.find.searchPlaceholder}
          label={t.find.searchLabel}
        />
        {liveReady && (
          <button className="btn scan-btn" onClick={() => setLive(true)}>
            <Icon name="scan" />
            {/* "Live" only where a photo can be scanned too; otherwise it is the one scanner, called what the dock calls it. */}
            <span className="scan-word">{photoScan ? t.find.live : t.find.scan}</span>
          </button>
        )}
        {photoScan && <ScanButton onPhoto={(f) => void onPhoto(f)} label={t.find.card} />}
        {careful && <ScanButton onPhoto={(f) => void onPhoto(f, true)} label={t.find.binderPage} icon="pages" />}
      </header>
      <div className="sheet-body" ref={body} onScroll={(e) => onList.current && (listScroll.current = e.currentTarget.scrollTop)}>
        <div className="sheet-tools">
          <div className="seg" role="group" aria-label={t.find.whichCards}>
            <button className={fancy ? 'on' : ''} aria-pressed={fancy} onClick={() => setFancy(true)}>
              {t.find.fancy}
            </button>
            <button className={fancy ? '' : 'on'} aria-pressed={!fancy} onClick={() => setFancy(false)}>
              {t.find.allCards}
            </button>
          </div>
          {(hits?.length || scanned) && <span className={`sheet-where look-hint ${pile.length === 0 ? 'look-hint--tag' : ''}`} />}
        </div>
        {error && <p className="note note--bad">{error}</p>}

        {(reading || scanned) && !searching && !set && (
          <section className="scan">
            {reading && <Loader label={reading === 'deep' ? t.find.readingDeep : t.find.readingPhoto} />}
            {scanned && !reading && (
              <>
                {scanned.found.length > 0 && (
                  <>
                    <div className="scan-head">
                      <h2>{t.find.found(scanned.found.length)}</h2>
                      {scanned.found.filter((h) => !h.list).length > 1 && (
                        <button className="btn btn--primary" onClick={() => void addAll()}>
                          {t.find.addAll(scanned.found.filter((h) => !h.list).length, list)}
                        </button>
                      )}
                    </div>
                    <Hits hits={scanned.found} onChange={onChange} onLook={setLook} priced />
                  </>
                )}
                {scanned.maybe.length > 0 && (
                  <>
                    <h2>{scanned.found.length > 0 ? t.find.notSure : t.find.couldBe}</h2>
                    <Hits hits={scanned.maybe} onChange={onChange} onLook={setLook} priced />
                  </>
                )}
                {scanned.found.length === 0 && scanned.maybe.length === 0 && <p className="note">{t.find.cantTell(careful)}</p>}
                <p className="hint">{scanned.deep ? t.find.readBy.deep : careful ? t.find.readBy.mac : t.find.readBy.quick}</p>
                <div className="actions scan-actions">
                  {photoScan && <ScanButton onPhoto={(f) => void onPhoto(f)} label={t.find.scanCard} />}
                  {careful && <ScanButton onPhoto={(f) => void onPhoto(f, true)} label={t.find.scanPage} icon="pages" />}
                  {careful && !scanned.deep && shot && (
                    <button className="btn" onClick={() => void read(shot, 'page')}>
                      {t.find.readAgain}
                    </button>
                  )}
                  <button
                    className="btn btn--quiet"
                    onClick={() => {
                      setScanned(null);
                      setShot(null);
                    }}
                  >
                    {t.find.clear}
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {set && !searching && <SetLayer onBack={() => setSet(null)} />}
        {set && !searching && (
          <h2 className="set-title">
            {set.logo ? <img src={set.logo} alt="" /> : null}
            <span>{set.name}</span>
          </h2>
        )}
        {(searching || set) && busy && !hits && <Placeholders kind="hits" />}
        {(searching || set) && hits?.length === 0 && !busy && <p className="note">{fancy ? t.find.noFancy : t.find.noCards}</p>}
        {(searching || set) && hits && hits.length > 0 && <Hits hits={hits} onChange={onChange} onLook={setLook} />}

        {!searching && !set && !scanned && !reading && (
          <>
            {!series && !error && <Placeholders kind="sets" count={16} />}
            {series?.map((s) => (
              <section key={s.id} className="series">
                <h2>{s.name}</h2>
                <ul className="sets">
                  {s.sets.map((x) => (
                    <li key={x.id}>
                      <button className="set" onClick={() => {
                        keepPlace();
                        setSet(x);
                      }} aria-label={t.find.setLabel(x.name, x.total)}>
                        <SetLogo name={x.name} logo={x.logo} symbol={x.symbol} />
                        <span className="set-name">{setCount(x.name, x.total, !!x.logo)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
      <ToTop target={body} className="to-top--sheet" />
      <TallyBar />
      {live && <LiveScan onClose={() => setLive(false)} onChange={onChange} onLook={setLook} />}
      {look && (
        <Detail
          id={look}
          onClose={() => setLook(null)}
          onChanged={() => {
            changed.current = true;
          }}
          onListChange={onChange}
        />
      )}
    </div>
  );
}
