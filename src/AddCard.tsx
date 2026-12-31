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
import { onFindFrom, type FindFrom } from './findFrom.ts';

/** The most cards one answer inside a filter holds (the server's `MOST_WITHIN`). */
const MOST = 400;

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

/** What the find screen shows: the words typed and the filters on, and (for coming back to it) the cards found and how far down. */
interface Place {
  q: string;
  set: CardSet | null;
  artist: string | null;
  fancy: boolean;
  hits: SearchHit[] | null;
  top: number;
}
/** An expansion known by id and name only, until the expansions list says more. */
const bare = (set: { id: string; name: string }): CardSet => ({ ...set, logo: null, symbol: null, total: 0, official: 0 });

/** While a set or an artist is picked it has its own step back: Back takes that filter off, not the whole add screen. */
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

export function AddCard({ list, photo, first = null, startLive = false, onClose, onChanged }: { list: ListName; photo?: File | null; /** Open on everything this artist drew, on this expansion, or on this Pokémon's cards. */ first?: FindFrom | null; startLive?: boolean; onClose: () => void; onChanged: () => void }) {
  const [q, setQ] = useState(first?.name ?? '');
  // The search can be kept inside one expansion (picked by its logo) and inside one artist's cards
  // (picked from the names offered while typing, or from a card's page). Each shows as a chip with a
  // cross, so it is plain why not every card is showing and how to get them back.
  const [artist, setArtist] = useState<string | null>(first?.artist ?? null);
  // Artists whose name matches what is being typed.
  const [named, setNamed] = useState<string[]>([]);
  // Illustration rares and the other high rarities are what the owners mostly look for, so that's the starting choice.
  const [fancy, setFancy] = useState(() => localStorage.getItem('searchFancy') !== '0');
  const [series, setSeries] = useState<Series[] | null>(null);
  const [set, setSet] = useState<CardSet | null>(() => (first?.set ? bare(first.set) : null));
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
  // An artist, an expansion or a Pokémon's name tapped on a card goes to its cards, and Back returns to what was showing
  // before (the artist's cards, a search), at the same place. Each such tap is one step on this trail.
  const [trail, setTrail] = useState<Place[]>([]);
  // The place being returned to, until its cards are asked for again: they stay on screen meanwhile.
  const returning = useRef<Place | null>(null);
  const tapped = useRef(!!first);
  const goTo = (what: FindFrom) => {
    // The card's page and the scanner close in the same moment; `back.ts` keeps the history right.
    setLook(null);
    setLive(false);
    const to = { set: what.set ? bare(what.set) : null, artist: what.artist ?? null, q: what.name ?? '' };
    if (to.set?.id !== set?.id || to.artist !== artist || to.q !== q) {
      keepPlace();
      setTrail((all) => [...all, { q, set, artist, fancy, hits, top: body.current?.scrollTop ?? 0 }]);
      setHits(null);
    }
    // A tap is not typing: its cards are asked for at once.
    tapped.current = true;
    setQ(to.q);
    setSet(to.set);
    setArtist(to.artist);
  };
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  const stepBack = () => {
    const to = trail[trail.length - 1];
    if (!to) return;
    returning.current = to;
    setTrail(trail.slice(0, -1));
    setQ(to.q);
    setSet(to.set);
    setArtist(to.artist);
    setFancy(to.fancy);
    setHits(to.hits);
  };
  useEffect(() => onFindFrom((what) => goToRef.current(what)), []);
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

  const inside = !!set || !!artist;
  // Inside a filter a card number alone is a search ("215" in this expansion); over every card it needs a name.
  const searching = q.trim().replace(/\d+/g, '').trim().length >= (/[㐀-鿿]/.test(q) ? 1 : 2) || (inside && q.trim().length > 0);

  // Only a press is remembered, not the switch a link makes for an expansion with no high rarities.
  const chooseFancy = (on: boolean) => {
    localStorage.setItem('searchFancy', on ? '1' : '0');
    setFancy(on);
  };
  useEffect(() => {
    api
      .sets()
      .then(setSeries)
      .catch((e: Error) => setError(e.message));
  }, []);
  // Artists to offer for what is typed (not while already looking at one artist's cards).
  useEffect(() => {
    const typed = q.trim();
    if (artist || typed.length < 2 || /\d/.test(typed)) {
      setNamed([]);
      return;
    }
    const stop = new AbortController();
    const wait = setTimeout(() => void api.artists(typed, stop.signal).then(setNamed, () => {}), 300);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [q, artist]);
  // The cards to show: what was typed, kept inside the picked expansion and artist when there are any.
  useEffect(() => {
    if (!searching && !inside) {
      setHits(null);
      return;
    }
    const back = returning.current;
    returning.current = null;
    const now = tapped.current;
    tapped.current = false;
    // Opening a set or an artist starts clean, coming back to one does not; while typing a search, the last results stay until the new ones come.
    if (!searching && !back) setHits(null);
    const stop = new AbortController();
    const wait = setTimeout(
      () => {
        setBusy(true);
        setError('');
        (searching || artist ? api.search(searching ? q : '', fancy, stop.signal, { set: set?.id, artist: artist ?? undefined }) : api.setCards(set!.id, fancy, stop.signal))
          // A tapped link never leads to an empty page: with no high rarities there, it shows all the cards.
          .then((found) => (now && fancy && found.length === 0 ? (tapped.current = true, setFancy(false)) : setHits(found)))
          .catch((e: Error) => e.name !== 'AbortError' && setError(e.message))
          .finally(() => !stop.signal.aborted && setBusy(false));
      },
      searching && !now ? 300 : 0,
    );
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [q, fancy, set, artist, searching, inside]);

  const showingList = !searching && !inside && !scanned && !reading && !!series;
  useLayoutEffect(() => {
    onList.current = showingList;
    if (body.current) body.current.scrollTop = showingList ? listScroll.current : (returning.current?.top ?? 0);
  }, [showingList, set, artist, trail.length]);

  const onChange = (id: string, now: ListName | null) => {
    const mark = (all: SearchHit[]) => all.map((h) => (h.id === id ? { ...h, list: now } : h));
    setHits((all) => (all ? mark(all) : null));
    setTrail((all) => all.map((p) => ({ ...p, hits: p.hits && mark(p.hits) })));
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

  // The filters picked here share one step back. What the screen was opened on has none: Back goes to the card it came from.
  const root = trail[0] ?? { set, artist };
  const opened = (root.set?.id ?? null) === (first?.set?.id ?? null) && root.artist === (first?.artist ?? null);
  // The logo comes with the expansions list; an expansion opened from a card starts without it.
  const logo = set && (set.logo ?? series?.flatMap((s) => s.sets).find((x) => x.id === set.id)?.logo);
  // Inside one expansion already, its name on every card leads nowhere new.
  const onSet = set && !artist ? undefined : (to: { id: string; name: string }) => goTo({ set: to });

  return (
    <div className={`sheet ${first ? 'sheet--over' : ''}`} role="dialog" aria-modal="true" aria-label={t.find.addTo[list]}>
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
          placeholder={inside ? t.find.searchInside : t.find.searchPlaceholder}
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
            <button className={fancy ? 'on' : ''} aria-pressed={fancy} onClick={() => chooseFancy(true)}>
              {t.find.fancy}
            </button>
            <button className={fancy ? '' : 'on'} aria-pressed={!fancy} onClick={() => chooseFancy(false)}>
              {t.find.allCards}
            </button>
          </div>
          {(hits?.length || scanned) && <span className={`sheet-where look-hint ${pile.length === 0 ? 'look-hint--tag' : ''}`} />}
        </div>
        {error && <p className="note note--bad">{error}</p>}

        {(reading || scanned) && !searching && !inside && (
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
                    <Hits hits={scanned.found} onChange={onChange} onLook={setLook} onSet={onSet} onName={(name) => goTo({ name })} searched={inside ? '' : q} priced />
                  </>
                )}
                {scanned.maybe.length > 0 && (
                  <>
                    <h2>{scanned.found.length > 0 ? t.find.notSure : t.find.couldBe}</h2>
                    <Hits hits={scanned.maybe} onChange={onChange} onLook={setLook} onSet={onSet} onName={(name) => goTo({ name })} searched={inside ? '' : q} priced />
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

        {/* One step back for the filters together, so swapping an expansion for an artist moves nothing in the history. */}
        {(root.set || root.artist) && !opened && (
          <SetLayer
            onBack={() => {
              setSet(null);
              setArtist(null);
            }}
          />
        )}
        {trail.map((_, i) => (
          <SetLayer key={i} onBack={stepBack} />
        ))}
        {inside && (
          <div className="within" role="group" aria-label={t.find.onlyIn}>
            <span className="within-word">{t.find.onlyIn}</span>
            {set && (
              <span className="within-chip">
                {logo ? <img src={logo} alt="" /> : null}
                <b>{set.name}</b>
                <button onClick={() => setSet(null)} aria-label={t.find.dropFilter(set.name)} title={t.find.dropFilter(set.name)}>
                  <Icon name="close" size={14} />
                </button>
              </span>
            )}
            {artist && (
              <span className="within-chip">
                <Icon name="brush" size={15} />
                <b>{t.find.artistChip(artist)}</b>
                <button onClick={() => setArtist(null)} aria-label={t.find.dropFilter(t.find.artistChip(artist))} title={t.find.dropFilter(t.find.artistChip(artist))}>
                  <Icon name="close" size={14} />
                </button>
              </span>
            )}
          </div>
        )}
        {named.length > 0 && !artist && (
          <div className="artists" role="group" aria-label={t.find.artists}>
            <span className="within-word">{t.find.artists}</span>
            {named.map((name) => (
              <button
                key={name}
                className="chip"
                title={t.find.artistCards(name)}
                onClick={() => {
                  keepPlace();
                  setQ('');
                  setArtist(name);
                }}
              >
                <Icon name="brush" size={15} /> {name}
              </button>
            ))}
          </div>
        )}
        {(searching || inside) && busy && !hits && <Placeholders kind="hits" />}
        {(searching || inside) && hits?.length === 0 && !busy && <p className="note">{inside && searching ? t.find.noneInside : fancy ? t.find.noFancy : t.find.noCards}</p>}
        {(searching || inside) && hits && hits.length > 0 && <Hits hits={hits} onChange={onChange} onLook={setLook} onSet={onSet} onName={(name) => goTo({ name })} searched={inside ? '' : q} />}
        {inside && hits && hits.length >= MOST && <p className="hint">{t.find.capped(MOST)}</p>}

        {!searching && !inside && !scanned && !reading && (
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
      <TallyBar onLists={(ids, now) => ids.forEach((id) => onChange(id, now))} onChanged={() => (changed.current = true)} />
      {live && <LiveScan onClose={() => setLive(false)} onChange={onChange} onChanged={() => (changed.current = true)} onLook={setLook} />}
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
