import { Loader, Placeholders } from './Loading.tsx';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';
import { pic, type CardDetail, type ListName, type SearchHit } from '../shared/types.ts';
import { Hits } from './Hits.tsx';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { PriceChart } from './charts.tsx';
import { foilFor, money, shortDate, story, underTarget } from './format.ts';
import { Change } from './Gallery.tsx';
import { HoloCard } from './HoloCard.tsx';
import { Pick } from './Pick.tsx';
import { t } from './i18n/index.ts';
import { CardName } from './CardName.tsx';
import { findFrom } from './findFrom.ts';

/** One card, big: hold and turn it, read its price and where the price has been, and jump to TCGplayer. */
export function Detail({ id, around = [], onGo, onClose, onChanged, onListChange, from }: { id: string; around?: string[]; onGo?: (id: string) => void; onClose: () => void; onChanged: () => void; onListChange?: (id: string, now: ListName | null) => void; /** Whose binder it was opened from, when not your own. */ from?: string }) {
  const [card, setCard] = useState<CardDetail | null>(null);
  const [error, setError] = useState('');
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [size, setSize] = useState(() => cardWidth());
  const [more, setMore] = useState<SearchHit[]>([]);
  // "Saved" shows for a moment after a change is kept, since the fields save themselves.
  const [savedAt, setSavedAt] = useState(0);
  useEffect(() => {
    if (!savedAt) return;
    const timer = setTimeout(() => setSavedAt(0), 2200);
    return () => clearTimeout(timer);
  }, [savedAt]);
  // Another card opened from the row at the bottom, shown over this one.
  const [look, setLook] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useBackLayer(onClose);
  // Stepping to the card before or after this one in the list it was opened from.
  const at = around.indexOf(id);
  const [slid, setSlid] = useState<'' | 'next' | 'back'>('');
  const step = (by: number) => {
    const to = around[at + by];
    if (at < 0 || !to || !onGo) return;
    setSlid(by > 0 ? 'next' : 'back');
    setLook(null);
    setAsking(false);
    setFull(false);
    onGo(to);
  };
  const stepRef = useRef(step);
  stepRef.current = step;
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // The card alone, as big as the screen allows, over a see-through backdrop.
  const [full, setFull] = useState(false);

  useEffect(() => {
    api
      .look(id)
      .then((c) => {
        setCard(c);
        setTarget(c.target?.toString() ?? '');
        setNote(c.note);
        // A card that isn't on a list usually comes with its price history; where the server hadn't it at hand, ask for it.
        if (!c.saved && c.productId != null && c.history.length < 2) {
          api
            .lookHistory(c)
            .then((h) => setCard((now) => (now && !now.saved && now.id === c.id ? { ...now, history: h.history, trend: h.trend } : now)))
            .catch(() => {});
        }
        // The other illustration rares and high rarities of the same set, to look through and maybe add.
        api
          .setCards(c.setId, true)
          .then((all) => setMore(all.filter((h) => h.id !== c.id)))
          .catch(() => setMore([]));
      })
      .catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(() => {
    // Only the page on top answers Escape.
    const onKey = (e: KeyboardEvent) => {
      if ([...document.querySelectorAll('.sheet')].pop() !== root.current) return;
      if (e.key === 'Escape') return goBack();
      // Left and right step through the cards, unless something is being typed.
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === 'ArrowRight') stepRef.current(1);
      if (e.key === 'ArrowLeft') stepRef.current(-1);
    };
    const onSize = () => setSize(cardWidth());
    addEventListener('keydown', onKey);
    addEventListener('resize', onSize);
    return () => {
      removeEventListener('keydown', onKey);
      removeEventListener('resize', onSize);
    };
  }, [onClose]);

  // The list behind is read again once the changes have settled, or as this page closes, not after every tap.
  const settling = useRef(0);
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;
  const tellList = () => {
    clearTimeout(settling.current);
    settling.current = window.setTimeout(() => {
      settling.current = 0;
      changedRef.current();
    }, 1200);
  };
  useEffect(
    () => () => {
      if (!settling.current) return;
      clearTimeout(settling.current);
      changedRef.current();
    },
    [],
  );
  // A change shows at once and is sent behind it, in the order it was made. The server's answer is taken
  // only when nothing newer is on its way; if it refuses, the card goes back to what the server has.
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);
  const save = (patch: Parameters<typeof api.update>[1]) => {
    const mine = ++latest.current;
    const show = (next: CardDetail) => mine === latest.current && setCard((now) => (now?.id === id ? next : now));
    setCard((now) => now && ({ ...now, ...patch } as CardDetail));
    sending.current = sending.current.then(async () => {
      try {
        const next = await api.update(id, patch);
        show(next);
        setSavedAt(Date.now());
        if (patch.list) onListChange?.(id, next.list);
        setError('');
        tellList();
      } catch (e) {
        setError((e as Error).message);
        await api.look(id).then(show, () => {});
      }
    });
    return sending.current;
  };
  const saveTarget = () => {
    const n = target.trim() === '' ? null : Number(target);
    if (n !== null && !(n > 0)) return setTarget(card?.target?.toString() ?? '');
    if (n !== (card?.target ?? null)) void save({ target: n });
  };

  if (!card)
    return (
      <div ref={root} className="sheet" role="dialog" aria-modal="true">
        <header className="sheet-bar">
          <span />
          <button className="btn" onClick={goBack}>
            <Icon name="back" /> {t.common.back}
          </button>
        </header>
        {error ? <p className="note">{error}</p> : <Loader label={t.detail.loadingCard} />}
      </div>
    );

  const trend = card.trend;
  const owned = card.list === 'binder';
  // The status is about your own lists; from someone else's binder it says so, or "In the binder" reads as theirs.
  const mine = !card.saved ? 'none' : owned ? 'binder' : 'wish';
  const status = from ? t.detail.statusFrom(from, mine) : t.detail.status[mine];
  const move = (list: ListName) => void save({ list });
  const add = async (list: ListName) => {
    try {
      await api.add(id, list);
      const saved = await api.look(id);
      setCard(saved);
      setError('');
      onListChange?.(id, list);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div ref={root} className="sheet" role="dialog" aria-modal="true" aria-label={card.name}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.back}
        </button>
        {at >= 0 && around.length > 1 && (
          <span className="where where--count">
            <button className="btn btn--icon bar-step" disabled={at <= 0} onClick={() => step(-1)} aria-label={t.detail.before}>
              <Icon name="left" />
            </button>
            {t.detail.count(at + 1, around.length)}
            <button className="btn btn--icon bar-step" disabled={at >= around.length - 1} onClick={() => step(1)} aria-label={t.detail.next}>
              <Icon name="right" />
            </button>
          </span>
        )}
        <span className="where where--status">{status}</span>
        <a className="btn btn--link" href={card.tcgplayerUrl} target="_blank" rel="noreferrer" aria-label={t.detail.openTcg}>
          <span>TCGplayer</span> <Icon name="out" size={16} />
        </a>
      </header>
      {at > 0 && (
        <button className="step step--back" onClick={() => step(-1)} aria-label={t.detail.before}>
          <Icon name="left" />
        </button>
      )}
      {at >= 0 && at < around.length - 1 && (
        <button className="step step--next" onClick={() => step(1)} aria-label={t.detail.next}>
          <Icon name="right" />
        </button>
      )}
      {full && card.image && <FullCard card={card} onClose={() => setFull(false)} />}
      <div
        key={card.id}
        className={`detail ${slid ? `detail--${slid}` : ''}`}
        onPointerDown={(e) => {
          // A sideways swipe anywhere but on the card itself (which turns under the finger) steps to the next card.
          swipe.current = e.pointerType !== 'mouse' && !(e.target as HTMLElement).closest('.hcard, .chart, .hits--row, input, textarea') ? { x: e.clientX, y: e.clientY } : null;
        }}
        onPointerCancel={() => (swipe.current = null)}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(e.clientY - s.y)) step(dx < 0 ? 1 : -1);
        }}
      >
        <div className="detail-stage">
          {/* Said over the card, in sight as soon as it opens (owner, 29 Dec 2026); the switch itself is further down. */}
          {card.saved && owned && !from && card.gotBy === 'pulled' && (
            <p className="stage-pulled">
              <Icon name="star" fill size={16} /> {t.common.pulledFromPack}
            </p>
          )}
          {card.image ? <HoloCard id={card.id} image={pic(card.image, 'high')} name={card.name} foil={foilFor(card.rarity, card.variant)} width={size} /> : <div className="face-blank">{card.name}</div>}
          {card.image && (
            <button className="stage-full" onClick={() => setFull(true)} aria-label={t.detail.fullView}>
              <Icon name="expand" />
            </button>
          )}
          <p className="hint">{t.detail.turnHint}</p>
          {/* On a phone the way to the card before and after sits under the card, in thumb's reach: tap an arrow, or swipe anywhere below the card. */}
          {at >= 0 && around.length > 1 && (
            <div className="stage-pager">
              <button className="btn btn--icon" disabled={at <= 0} onClick={() => step(-1)} aria-label={t.detail.before}>
                <Icon name="left" />
              </button>
              <span>{t.detail.pager(at + 1, around.length)}</span>
              <button className="btn btn--icon" disabled={at >= around.length - 1} onClick={() => step(1)} aria-label={t.detail.next}>
                <Icon name="right" />
              </button>
            </div>
          )}
        </div>
        <div className="detail-info">
          <h1>
            <CardName name={card.name} onFind={(name) => findFrom({ name })} />
          </h1>
          <p className="detail-set">
            {/* Where it is from: a tap shows the other cards of that expansion, as the artist's name does theirs. */}
            <button className="artist-link" onClick={() => findFrom({ set: { id: card.setId, name: card.setName } })} title={t.find.setMore(card.setName)}>
              {card.setName}
            </button>{' '}
            · {card.number}
            {card.rarity && card.rarity !== 'None' && ` · ${card.rarity}`}
            <span className="detail-status"> · {status}</span>
          </p>
          {/* Who drew it: a tap shows everything else they drew. */}
          {card.artist && (
            <p className="detail-artist">
              {t.detail.artBy(
                <button className="artist-link" onClick={() => findFrom({ artist: card.artist })} title={t.detail.artByMore(card.artist)}>
                  {card.artist}
                </button>,
              )}
            </p>
          )}
          {card.saved && card.variants.length > 1 && (
            <div className="field field--row">
              <span>{t.detail.printing}</span>
              <Pick label={t.detail.printing} value={card.variant} onChange={(variant) => void save({ variant })} options={card.variants.map((v) => ({ value: v, label: v }))} />
            </div>
          )}

          <section className="panel">
            <div className="now">
              <b>{money(trend.now)}</b>
              <span>
                {t.detail.marketPrice}
                {card.variant ? ` · ${card.variant}` : ''}
                {card.priceUpdated && ` · ${shortDate(card.priceUpdated)}`}
              </span>
            </div>
            {underTarget(card) && <p className="callout">{t.detail.atTarget(money(card.target))}</p>}
            {story(trend) && <p className="story">{story(trend)}</p>}
            <div className="moves">
              <Change value={trend.d7} label={t.detail.ranges.d7} owned={owned} />
              <Change value={trend.d30} label={t.detail.ranges.d30} owned={owned} />
              <Change value={trend.d90} label={t.detail.ranges.d90} owned={owned} />
            </div>
            <PriceChart history={card.history} target={owned ? null : card.target} />
            {card.productId == null && <p className="note">{t.detail.noListing}</p>}
          </section>

          {!card.saved && (
            <section className="panel form">
              <div className="actions">
                <button className="btn btn--primary" onClick={() => void add('wish')}>
                  <Icon name="plus" /> {t.common.wishList}
                </button>
                <button className="btn" onClick={() => void add('binder')}>
                  <Icon name="plus" /> {t.common.binder}
                </button>
              </div>
              {error && <p className="note note--bad">{error}</p>}
            </section>
          )}
          {card.saved && <section className="panel form">
            {/* Opened from someone else's binder: these fields are your own copy, not theirs. */}
            {from && <b className="sub-title">{t.detail.ownEntry(owned)}</b>}
            {owned && (
              <div className="field">
                <span>{t.detail.howGot}</span>
                <div className="seg seg--wide" role="group" aria-label={t.detail.howGot}>
                  <button className={card.gotBy === 'pulled' ? '' : 'on'} aria-pressed={card.gotBy !== 'pulled'} onClick={() => card.gotBy === 'pulled' && void save({ gotBy: null })}>
                    {t.detail.bought}
                  </button>
                  <button className={card.gotBy === 'pulled' ? 'on' : ''} aria-pressed={card.gotBy === 'pulled'} onClick={() => card.gotBy !== 'pulled' && void save({ gotBy: 'pulled' })}>
                    {t.common.pulledFromPack}
                  </button>
                </div>
              </div>
            )}
            {owned ? (
              <label className="field">
                <span>{t.detail.quantity}</span>
                <input type="number" min={1} max={999} inputMode="numeric" defaultValue={card.qty} onBlur={(e) => Number(e.target.value) !== card.qty && void save({ qty: Number(e.target.value) || 1 })} />
              </label>
            ) : (
              <>
                <label className="field">
                  <span>{t.detail.targetPrice}</span>
                  <input inputMode="decimal" value={target} placeholder="$0.00" onChange={(e) => setTarget(e.target.value)} onBlur={saveTarget} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                </label>
                <div className="field">
                  <span>{t.detail.priority}</span>
                  <div className="rating" role="group" aria-label={t.detail.priority}>
                    {[1, 2, 3].map((n) => (
                      <button key={n} className={n <= card.want ? 'on' : ''} aria-pressed={card.want === n} onClick={() => void save({ want: n })} aria-label={t.detail.wants[n - 1]}>
                        <Icon name="heart" fill={n <= card.want} size={22} />
                      </button>
                    ))}
                    <small>{t.detail.wants[card.want - 1]}</small>
                  </div>
                </div>
              </>
            )}
            <label className="field">
              <span>{t.detail.note}</span>
              <textarea rows={2} value={note} placeholder={t.detail.notePlaceholder} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== card.note && void save({ note })} />
            </label>
            <div className="actions">
              {owned ? (
                <button className="btn" onClick={() => move('wish')}>
                  {t.detail.moveToWish}
                </button>
              ) : (
                <button className="btn" onClick={() => move('binder')}>
                  {t.detail.moveToBinder}
                </button>
              )}
              {asking ? (
                <>
                  <button
                    className="btn btn--danger"
                    onClick={async () => {
                      await api.remove(id);
                      onListChange?.(id, null);
                      onChanged();
                      onClose();
                    }}
                  >
                    {t.detail.yesRemove}
                  </button>
                  <button className="btn" onClick={() => setAsking(false)}>
                    {t.detail.keep}
                  </button>
                </>
              ) : (
                <button className="btn btn--quiet btn--warn" onClick={() => setAsking(true)}>
                  {t.detail.remove}
                </button>
              )}
              {savedAt > 0 && !asking && (
                <span className="saved" role="status">
                  <Icon name="check" size={14} /> {t.detail.saved}
                </span>
              )}
            </div>
            {error && <p className="note note--bad">{error}</p>}
          </section>}

          {more.length > 0 && (
            <section className="more">
              <h2>{t.detail.more(card.setName)}</h2>
              <Hits
                row
                hits={more}
                onLook={setLook}
                onChange={(hid, now) => {
                  setMore((all) => all.map((h) => (h.id === hid ? { ...h, list: now } : h)));
                  onChanged();
                }}
              />
            </section>
          )}
        </div>
      </div>
      {look && (
        <Detail
          id={look}
          onClose={() => setLook(null)}
          onChanged={onChanged}
          onListChange={(hid, now) => {
            setMore((all) => all.map((h) => (h.id === hid ? { ...h, list: now } : h)));
            onListChange?.(hid, now);
          }}
        />
      )}
    </div>
  );
}

/** As big as fits: most of a phone's width, or a good size beside the prices on a desktop. */
function cardWidth() {
  const wide = innerWidth >= 900;
  return Math.round(wide ? Math.min(380, innerWidth * 0.3, (innerHeight - 190) * (63 / 88)) : Math.min(300, innerWidth * 0.66, innerHeight * 0.5 * (63 / 88)));
}

/** The card by itself, as large as fits, over a backdrop the page shows through. A tap on the backdrop (or Back) closes it; the card still turns and flips. */
function FullCard({ card, onClose }: { card: CardDetail; onClose: () => void }) {
  useBackLayer(onClose);
  const fit = () => Math.round(Math.min(innerWidth - 24, ((innerHeight - 96) * 63) / 88, 620));
  const [width, setWidth] = useState(fit);
  useEffect(() => {
    const onSize = () => setWidth(fit());
    addEventListener('resize', onSize);
    return () => removeEventListener('resize', onSize);
  }, []);
  return (
    <div className="fullcard" role="dialog" aria-modal="true" aria-label={t.detail.fullLabel(card.name)} onClick={(e) => e.target === e.currentTarget && goBack()}>
      <HoloCard id={card.id} image={pic(card.image!, 'high')} name={card.name} foil={foilFor(card.rarity, card.variant)} width={width} />
      <button className="btn btn--icon fullcard-close" onClick={goBack} aria-label={t.detail.closeFull}>
        <Icon name="close" />
      </button>
    </div>
  );
}
