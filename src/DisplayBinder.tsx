import { Loader, Placeholders } from './Loading.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon.tsx';
import { otherPicture, pic, type BinderPage, type WishCard } from '../shared/types.ts';
import { api } from './api.ts';
import { money } from './format.ts';
import { t } from './i18n/index.ts';
import { SearchBox } from './SearchBox.tsx';
import { MOST_SHOWN, ShowcasePicker } from './Showcase.tsx';

/**
 * The display binder: the binder's cards laid out in pockets, a page at a time, the way the owners
 * want to show them (a set together, favourites side by side). It only arranges what's already in
 * the binder, so nothing has to be searched for:
 *  - "Arrange" opens a tray of the cards not placed yet. Tap one and it drops into the next empty
 *    pocket; on a computer it can also be dragged to a pocket.
 *  - Tap a card in a pocket, then another pocket, to move or swap; or drag it there. On a phone,
 *    hold a card for a moment and it lifts under the finger to be dragged to a pocket (to the
 *    screen's edge to carry it to the next page).
 *  - Swipe sideways and the page follows the finger and turns.
 *  - "Fill by set" lays the whole binder out by set and number in one go, to tidy from there.
 * Outside Arrange, tapping a card opens its page as usual. Every change is saved straight away.
 *
 * Under a page's name it says whether that page is on the profile, beside the way to choose which
 * pages are (three at most; the picker is in Showcase.tsx).
 *
 * Given `shown` (somebody else's pages, already read) it only shows: the pages turn and a card
 * opens, but there is no Arrange, nothing lifts and nothing is saved. `hideWorth` leaves out what a
 * page is worth, for a profile that doesn't show that.
 */

type Spot = { page: number; slot: number };
/** What is being dragged: a card out of a pocket, or one from the tray. */
type Src = { kind: 'pocket'; spot: Spot; image: string } | { kind: 'tray'; id: string; image: string };
const COLS = { 4: 2, 9: 3, 12: 4 } as const;
const natural = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** The whole binder by set and number, nine to a page, each page named for its set. Sets with a card or two share "Mixed" pages at the end. */
export function fillBySet(cards: WishCard[]): BinderPage[] {
  const sets = new Map<string, WishCard[]>();
  for (const c of [...cards].sort((a, b) => natural(a.setId, b.setId) || natural(a.number, b.number))) sets.set(c.setName, [...(sets.get(c.setName) ?? []), c]);
  const pages: BinderPage[] = [];
  const page = (title: string, ids: string[]) => pages.push({ title, size: 9, slots: Array.from({ length: 9 }, (_, i) => ids[i] ?? null) });
  const loose: string[] = [];
  for (const [name, list] of sets) {
    if (list.length < 3) {
      loose.push(...list.map((c) => c.id));
      continue;
    }
    for (let i = 0; i < list.length; i += 9) page(list.length > 9 ? `${name} (${i / 9 + 1})` : name, list.slice(i, i + 9).map((c) => c.id));
  }
  for (let i = 0; i < loose.length; i += 9) page(t.pages.mixed, loose.slice(i, i + 9));
  return pages;
}

export function DisplayBinder({ cards, onOpen, shown, hideWorth }: { cards: WishCard[]; onOpen: (id: string, order?: string[]) => void; shown?: BinderPage[]; hideWorth?: boolean }) {
  const readOnly = !!shown;
  const [pages, setPages] = useState<BinderPage[] | null>(shown ?? null);
  const [at, setAt] = useState(0);
  const [arranging, setArranging] = useState(false);
  const [held, setHeld] = useState<Spot | null>(null);
  const [find, setFind] = useState('');
  const [asking, setAsking] = useState<'' | 'fill' | 'remove'>('');
  // Choosing which pages the profile shows (Showcase.tsx).
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(0);
  // Touch gestures on the page: a sideways swipe turns it, a held card is dragged. See `gesture` below.
  const root = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState<'' | 'next' | 'back'>('');
  const [lifted, setLifted] = useState<Src | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const g = useRef<{ id: number; x: number; y: number; mode: 'wait' | 'swipe' | 'drag' | 'off'; src: Src | null; hold: number; edge: number; onPage: boolean } | null>(null);
  const noClick = useRef(false);

  useEffect(() => {
    if (readOnly) return;
    api
      .pages()
      .then(setPages)
      .catch((e: Error) => setError(e.message));
  }, [readOnly]);

  // The floating Scan and Add bar would sit on the pockets while arranging; styles.css hides it then.
  useEffect(() => {
    document.body.classList.toggle('is-arranging', arranging);
    return () => document.body.classList.remove('is-arranging');
  }, [arranging]);

  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const placed = useMemo(() => new Set((pages ?? []).flatMap((p) => p.slots).filter((id): id is string => !!id)), [pages]);
  const tray = useMemo(() => {
    const words = find.toLowerCase().trim();
    return cards.filter((c) => !placed.has(c.id) && (!words || `${c.name} ${c.setName} ${c.artist}`.toLowerCase().includes(words))).sort((a, b) => natural(a.setId, b.setId) || natural(a.number, b.number));
  }, [cards, placed, find]);

  /** Changes the arrangement and saves it a moment later (so a burst of taps is one save). */
  const change = (pages: BinderPage[]) => {
    // Every page says whether it is shown, so the server never has to guess (see PUT /api/pages).
    const next = pages.map((p) => ({ ...p, shown: !!p.shown }));
    setPages(next);
    clearTimeout(saving.current);
    saving.current = window.setTimeout(() => {
      api.savePages(next).then(
        () => setError(''),
        (e: Error) => setError(t.pages.notSaved(e.message)),
      );
    }, 500);
  };
  const edit = (fn: (draft: BinderPage[]) => void) => {
    const draft = (pages ?? []).map((p) => ({ ...p, slots: [...p.slots] }));
    fn(draft);
    change(draft);
  };

  // While a card is being dragged the screen must not scroll under it (only a non-passive listener can say so).
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (g.current?.mode === 'drag') e.preventDefault();
    };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, [pages == null, pages?.length === 0]);

  if (!pages) return error ? <p className="note">{error}</p> : <Loader label={t.pages.loading} />;

  const page = pages[Math.min(at, pages.length - 1)];
  const here = Math.min(at, Math.max(0, pages.length - 1));
  const go = (n: number) => {
    const to = Math.max(0, Math.min(pages.length - 1, n));
    if (to !== here) setTurn(to > here ? 'next' : 'back');
    setAt(to);
    setHeld(null);
  };
  const addPage = () => {
    edit((d) => d.push({ title: '', size: 9, slots: Array(9).fill(null) }));
    setAt(pages.length);
    setArranging(true);
  };
  /** Puts a tray card in a pocket: the one given, or the next empty one on this page. */
  const place = (id: string, slot?: number) => {
    const to = slot ?? page?.slots.findIndex((s) => s === null) ?? -1;
    if (!page || to < 0) return setError(t.pages.pageFull);
    setError('');
    edit((d) => {
      d[here]!.slots[to] = id;
    });
  };
  /** Moves the held pocket card to another pocket, swapping if that one is taken. */
  const moveTo = (to: Spot, from = held) => {
    if (!from) return;
    edit((d) => {
      const a = d[from.page]!.slots[from.slot] ?? null;
      d[from.page]!.slots[from.slot] = d[to.page]!.slots[to.slot] ?? null;
      d[to.page]!.slots[to.slot] = a;
    });
    setHeld(null);
  };
  const tapPocket = (slot: number) => {
    if (noClick.current) return;
    const id = page!.slots[slot];
    // From a card's page, previous and next follow the pockets in page order.
    if (!arranging) return id && onOpen(id, pages!.flatMap((p) => p.slots).filter((x): x is string => !!x));
    if (held) return held.page === here && held.slot === slot ? setHeld(null) : moveTo({ page: here, slot });
    if (id) setHeld({ page: here, slot });
  };
  const takeOut = () => {
    if (!held) return;
    edit((d) => {
      d[held.page]!.slots[held.slot] = null;
    });
    setHeld(null);
  };
  const resize = (size: BinderPage['size']) =>
    edit((d) => {
      const p = d[here]!;
      const keep = p.slots.filter((s) => s !== null).slice(0, size);
      p.size = size;
      p.slots = Array.from({ length: size }, (_, i) => keep[i] ?? null);
    });
  const showing = pages.filter((p) => p.shown).length;
  const worth = (p: BinderPage) => p.slots.reduce((sum, id) => sum + ((id && byId.get(id)?.trend.now) || 0) * ((id && byId.get(id)?.qty) || 1), 0);

  /* Touch gestures. One finger at a time:
     - it moves sideways on the page straight away: the page follows it and turns on release;
     - it rests on a card for a third of a second: the card lifts and follows the finger to a pocket;
     - anything else is left to the browser (scrolling the screen or the tray). */
  const finish = () => {
    const now = g.current;
    if (now) {
      clearTimeout(now.hold);
      clearTimeout(now.edge);
    }
    g.current = null;
    setLifted(null);
    setOver(null);
    if (ghost.current) ghost.current.style.display = 'none';
  };
  const pocketAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-slot]');
    return el ? Number(el.dataset.slot) : null;
  };
  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || g.current) return;
    const target = e.target as HTMLElement;
    const pocket = target.closest<HTMLElement>('[data-slot]');
    const trayCard = target.closest<HTMLElement>('[data-tray]');
    const slot = pocket ? Number(pocket.dataset.slot) : null;
    const id = slot != null ? page!.slots[slot] : (trayCard?.dataset.tray ?? null);
    const image = (id && byId.get(id)?.image) || '';
    const src: Src | null = id && !readOnly ? (slot != null ? { kind: 'pocket', spot: { page: here, slot }, image } : { kind: 'tray', id, image }) : null;
    const start = { id: e.pointerId, x: e.clientX, y: e.clientY, mode: 'wait' as const, src, hold: 0, edge: 0, onPage: !!target.closest('.bpage') };
    g.current = start;
    if (src) {
      start.hold = window.setTimeout(() => {
        if (g.current !== start || start.mode !== 'wait') return;
        g.current = { ...start, mode: 'drag' };
        setArranging(true);
        setHeld(null);
        setLifted(src);
        navigator.vibrate?.(12);
        const el = ghost.current!;
        el.style.display = 'block';
        el.style.transform = `translate(${start.x}px, ${start.y}px)`;
      }, 330);
    }
  };
  const move = (e: React.PointerEvent) => {
    const now = g.current;
    if (!now || e.pointerId !== now.id) return;
    const dx = e.clientX - now.x;
    const dy = e.clientY - now.y;
    if (now.mode === 'wait' && Math.hypot(dx, dy) > 10) {
      clearTimeout(now.hold);
      // Sideways on the page is a page turn; anything else is the browser's scroll.
      now.mode = now.onPage && Math.abs(dx) > 1.4 * Math.abs(dy) ? 'swipe' : 'off';
    }
    if (now.mode === 'swipe' && sheet.current) {
      // The page follows the finger; at the first and last page it only gives a little.
      const stuck = (dx > 0 && here === 0) || (dx < 0 && here >= pages.length - 1);
      const x = stuck ? dx * 0.25 : dx;
      sheet.current.style.transition = 'none';
      sheet.current.style.transform = `translateX(${x}px) rotate(${x * 0.012}deg)`;
      sheet.current.style.opacity = String(1 - Math.min(0.5, Math.abs(x) / 600));
    }
    if (now.mode === 'drag') {
      ghost.current!.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      setOver(pocketAt(e.clientX, e.clientY));
      // Held at the screen's edge, the card is carried to the page before or after.
      const side = e.clientX < 26 ? -1 : e.clientX > innerWidth - 26 ? 1 : 0;
      if (!side) {
        clearTimeout(now.edge);
        now.edge = 0;
      } else if (!now.edge) {
        now.edge = window.setTimeout(() => {
          now.edge = 0;
          setAt((n) => Math.max(0, Math.min(pages.length - 1, n + side)));
        }, 650);
      }
    }
  };
  const up = (e: React.PointerEvent) => {
    const now = g.current;
    if (!now || e.pointerId !== now.id) return;
    if (now.mode === 'swipe' && sheet.current) {
      const dx = e.clientX - now.x;
      const dir = dx < 0 ? 1 : -1;
      const can = Math.abs(dx) > 60 && here + dir >= 0 && here + dir < pages.length;
      const el = sheet.current;
      el.style.transition = 'transform 0.16s ease-out, opacity 0.16s ease-out';
      if (can) {
        el.style.transform = `translateX(${-dir * 110}%)`;
        el.style.opacity = '0';
        setTimeout(() => go(here + dir), 150);
      } else {
        el.style.transform = '';
        el.style.opacity = '';
      }
    }
    if (now.mode === 'drag' && e.type === 'pointerup') {
      const slot = pocketAt(e.clientX, e.clientY);
      if (slot != null && now.src) {
        if (now.src.kind === 'tray') place(now.src.id, slot);
        else moveTo({ page: here, slot }, now.src.spot);
      }
    }
    if (now.mode !== 'wait') {
      // The tap that would follow a drag or a swipe isn't a tap.
      noClick.current = true;
      setTimeout(() => (noClick.current = false), 350);
    }
    finish();
  };
  if (pages.length === 0 && readOnly) return null;
  if (pages.length === 0)
    return (
      <div className="empty">
        <p>{t.pages.emptyIntro}</p>
        <div className="actions">
          <button className="btn btn--primary" disabled={cards.length === 0} onClick={() => change(fillBySet(cards))}>
            {t.pages.fillBySet}
          </button>
          <button className="btn" onClick={addPage}>
            {t.pages.startEmpty}
          </button>
        </div>
        {error && <p className="note note--bad">{error}</p>}
      </div>
    );

  return (
    <section className="dbinder" ref={root} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => g.current && e.preventDefault()}>
      <div className="dbinder-bar">
        <button className="btn btn--round" onClick={() => go(here - 1)} disabled={here === 0} aria-label={t.pages.pageBefore}>
          <Icon name="left" />
        </button>
        <span className="dbinder-at">
          {t.pages.pageOf(here + 1, pages.length)}
          {!hideWorth && <small>{t.pages.onThisPage(money(worth(page!)))}</small>}
        </span>
        <button className="btn btn--round" onClick={() => go(here + 1)} disabled={here >= pages.length - 1} aria-label={t.pages.pageNext}>
          <Icon name="right" />
        </button>
        {!readOnly && (
          <button className={`btn ${arranging ? 'btn--primary' : ''}`} aria-pressed={arranging} onClick={() => (setArranging(!arranging), setHeld(null), setAsking(''))}>
            {arranging ? t.pages.doneArranging : t.pages.arrange}
          </button>
        )}
      </div>

      {arranging ? (
        <input className="dbinder-title" value={page!.title} placeholder={t.pages.titlePlaceholder} aria-label={t.pages.titleLabel} onChange={(e) => edit((d) => void (d[here]!.title = e.target.value))} />
      ) : (
        page!.title && <h2 className="dbinder-name">{page!.title}</h2>
      )}

      {!readOnly && !arranging && (
        <div className="dbinder-show">
          {page!.shown ? (
            <span className="dbinder-mark">
              <Icon name="check" size="1em" /> {t.pages.onProfile}
            </span>
          ) : (
            <span className="dbinder-mark dbinder-mark--off">{t.pages.notOnProfile}</span>
          )}
          <button className="btn" onClick={() => setPicking(true)}>
            {t.pages.choosePages}{' '}
            <span className="dbinder-count">
              {showing}/{MOST_SHOWN}
            </span>
          </button>
        </div>
      )}

      <div key={here} ref={sheet} className={`bpage bpage--${page!.size} ${arranging ? 'is-arranging' : ''} ${turn ? `bpage--${turn}` : ''}`} style={{ ['--cols' as string]: COLS[page!.size] }}>
        {page!.slots.map((id, slot) => {
          const card = id ? byId.get(id) : undefined;
          const isHeld = (held?.page === here && held.slot === slot) || (lifted?.kind === 'pocket' && lifted.spot.page === here && lifted.spot.slot === slot);
          return (
            <button
              key={slot}
              data-slot={slot}
              className={`pocket ${card ? '' : 'pocket--empty'} ${isHeld ? 'is-held' : ''} ${(held || lifted) && !isHeld ? 'is-target' : ''} ${lifted && over === slot ? 'is-over' : ''}`}
              onClick={() => tapPocket(slot)}
              draggable={arranging && !!card}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', `pocket:${here}:${slot}`);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => arranging && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const [kind, a, b] = e.dataTransfer.getData('text/plain').split(':');
                if (kind === 'tray' && a) place(a, slot);
                if (kind === 'pocket') moveTo({ page: here, slot }, { page: Number(a), slot: Number(b) });
              }}
              aria-label={card ? t.pages.pocketLabel(card.name, card.setName, arranging ? (isHeld ? 'held' : 'pick') : null) : arranging ? t.pages.emptyPocket : t.pages.empty}
              disabled={!arranging && !card}
            >
              {card ? card.image ? <img src={pic(card.image, 'high')} onError={otherPicture(card.id)} alt="" loading="lazy" draggable={false} /> : <span className="pocket-name">{card.name}</span> : arranging && <span className="pocket-plus">{held ? t.pages.moveHere : ''}</span>}
              {card?.gotBy === 'pulled' && (
                <i className="pocket-star" aria-label={t.common.pulledFromPack}>
                  <Icon name="star" fill size="62%" />
                </i>
              )}
            </button>
          );
        })}
      </div>

      {arranging && (
        <div className="dbinder-tools">
          {held ? (
            <div className="actions">
              <span className="hint">{t.pages.heldHint}</span>
              <button className="btn" onClick={takeOut}>
                {t.pages.takeOut}
              </button>
              <button className="btn btn--quiet" onClick={() => setHeld(null)}>
                {t.pages.putBack}
              </button>
            </div>
          ) : (
            <div className="actions">
              <div className="seg" role="group" aria-label={t.pages.pocketsLabel}>
                {([4, 9, 12] as const).map((n) => (
                  <button key={n} className={page!.size === n ? 'on' : ''} aria-pressed={page!.size === n} onClick={() => resize(n)}>
                    {t.pages.nPockets(n)}
                  </button>
                ))}
              </div>
              <button className="btn" onClick={addPage}>
                {t.pages.addPage}
              </button>
              {asking === 'remove' ? (
                <>
                  <button
                    className="btn btn--danger"
                    onClick={() => {
                      edit((d) => void d.splice(here, 1));
                      setAt(Math.max(0, here - 1));
                      setAsking('');
                    }}
                  >
                    {t.pages.yesRemove}
                  </button>
                  <button className="btn" onClick={() => setAsking('')}>
                    {t.pages.keep}
                  </button>
                </>
              ) : (
                <button className="btn btn--quiet btn--warn" onClick={() => setAsking('remove')}>
                  {t.pages.removePage}
                </button>
              )}
              {asking === 'fill' ? (
                <>
                  <button
                    className="btn btn--danger"
                    onClick={() => {
                      change(fillBySet(cards));
                      setAt(0);
                      setAsking('');
                    }}
                  >
                    {t.pages.yesReplace}
                  </button>
                  <button className="btn" onClick={() => setAsking('')}>
                    {t.pages.keep}
                  </button>
                </>
              ) : (
                <button className="btn btn--outline" onClick={() => setAsking('fill')}>
                  {t.pages.fillAll}
                </button>
              )}
            </div>
          )}
          {error && <p className="note note--bad">{error}</p>}

          <div className="tray">
            <div className="tray-head">
              <b>
                {t.pages.notPlaced} <span>{tray.length}</span>
              </b>
              <SearchBox value={find} onChange={setFind} placeholder={t.pages.searchThese} label={t.pages.searchTheseLabel} />
            </div>
            {tray.length === 0 ? (
              <p className="note">{find ? t.pages.noneMatch : t.pages.allPlaced}</p>
            ) : (
              <ul className="tray-cards">
                {tray.map((c) => (
                  <li key={c.id}>
                    <button className="tray-card" data-tray={c.id} onClick={() => !noClick.current && place(c.id)} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', `tray:${c.id}`)} aria-label={t.pages.trayCard(c.name, c.setName)}>
                      {c.image ? <img src={pic(c.image, 'low')} onError={otherPicture(c.id)} alt="" loading="lazy" draggable={false} /> : <span className="pocket-name">{c.name}</span>}
                      <span>{c.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="hint">{t.pages.trayHint}</p>
          </div>
        </div>
      )}
      {picking && createPortal(<ShowcasePicker pages={pages} cards={cards} onClose={() => setPicking(false)} onSave={(next) => api.savePages(next).then((saved) => setPages(saved))} />, document.body)}
      {/* The card under the finger while it's being dragged. */}
      <div className="drag-ghost" ref={ghost} aria-hidden>
        {lifted?.image && <img src={pic(lifted.image, 'low')} alt="" />}
      </div>
    </section>
  );
}
