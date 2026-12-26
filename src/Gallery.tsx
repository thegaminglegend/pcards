import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';
import { otherPicture, pic, type PricePoint, type WishCard } from '../shared/types.ts';
import { Spark } from './charts.tsx';
import { arrow, direction, foilFor, money, mood, pct, underTarget } from './format.ts';
import { t } from './i18n/index.ts';
import { tally, useTally } from './Tally.tsx';

/** A small sum with its cents, where `money` would round a few dollars' change away. */
const toCents = (n: number) => '$' + n.toFixed(2);

/** A price change. Green is good news: a fall for a card we want, a rise for one we own. The arrow and number say it without colour. */
export function Change({ value, label, owned = false, amount }: { value: number | null; label?: string; owned?: boolean; amount?: number }) {
  // With a dollar amount to show (the binder's total), any change of a cent or more counts; a card's own price is "flat" under 1%.
  const dir = amount != null && value != null ? (amount <= -0.005 ? 'down' : amount >= 0.005 ? 'up' : 'flat') : direction(value);
  if (dir === 'none') return <span className="chg chg--none">{label ? `${label} —` : t.gallery.isNew}</span>;
  return (
    <span className={`chg chg--${mood(dir, owned)}`}>
      {label && <i>{label}</i>}
      {arrow[dir]} {dir === 'flat' ? (amount != null ? t.gallery.noChange : t.gallery.flat) : `${amount != null ? `${toCents(Math.abs(amount))} · ` : ''}${Math.abs(value! * 100) < 0.1 ? '' : pct(value!)}`.replace(/ · $/, '')}
    </span>
  );
}

/** The mark of a card pulled from a pack ourselves: a gold star. */
export function Pulled() {
  return (
    <span className="star" role="img" aria-label={t.common.pulledFromPack} title={t.common.pulledFromPack}>
      <Icon name="star" fill size="62%" />
    </span>
  );
}

function Badges({ card }: { card: WishCard }) {
  if (card.list === 'binder')
    return (
      <>
        {card.gotBy === 'pulled' && <Pulled />}
        {card.qty > 1 && <span className="badge badge--qty">×{card.qty}</span>}
      </>
    );
  return (
    <>
      {underTarget(card) && <span className="badge badge--buy">{t.gallery.atYourPrice}</span>}
      {!underTarget(card) && card.trend.nearLow && <span className="badge badge--low">{t.gallery.nearLow}</span>}
    </>
  );
}

/** The set and collector number. The number tells printings apart, so it never gives way: the set name shortens instead. */
export function Ident({ card, className = '' }: { card: { setName: string; number: string }; className?: string }) {
  return (
    <span className={`ident ${className}`}>
      <span>{card.setName}</span>
      <span>· {card.number}</span>
    </span>
  );
}

/** The last 30 days of a card's price line: what sits beside its 30-day change. */
const month = (points: PricePoint[]) => {
  const from = new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10);
  return points.filter((p) => p.d >= from);
};

const hearts = (n: number) => '♥'.repeat(n);

/** The picture of a card on the shelf: it leans toward the mouse, and a holo gets a band of light. */
function CardFace({ card }: { card: WishCard }) {
  const foil = foilFor(card.rarity, card.variant);
  return (
    <div
      className={`face face--${foil}`}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', ((e.clientX - r.left) / r.width).toFixed(3));
        e.currentTarget.style.setProperty('--my', ((e.clientY - r.top) / r.height).toFixed(3));
      }}
    >
      {card.image ? <img src={pic(card.image, 'high')} onError={otherPicture(card.id)} alt="" loading="lazy" draggable={false} /> : <div className="face-blank">{card.name}</div>}
      {foil !== 'none' && <i className="face-foil" />}
      <i className="face-glare" />
    </div>
  );
}

/**
 * On a phone the shelf is two cards across, or three or four smaller ones for looking through a lot quickly
 * (owner, 25 Dec 2026: two fingers pinched together for one more across, spread apart for one fewer, one step a gesture). The choice is kept on the device.
 */
function useColumns() {
  const [across, setAcross] = useState(() => Math.min(4, Math.max(2, Number(localStorage.getItem('gridCols')) || 2)));
  const apart = useRef(0);
  const span = (t: React.TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
  const step = (by: number) => {
    const next = Math.min(4, Math.max(2, across + by));
    apart.current = 0; // one step for each gesture: lift the fingers to go further
    if (next === across) return;
    setAcross(next);
    localStorage.setItem('gridCols', String(next));
    navigator.vibrate?.(10);
  };
  return {
    across,
    onTouchStart: (e: React.TouchEvent) => void (apart.current = e.touches.length === 2 ? span(e.touches) : 0),
    onTouchMove: (e: React.TouchEvent) => {
      if (e.touches.length !== 2 || !apart.current) return;
      const by = span(e.touches) / apart.current;
      // Pinching in makes the cards smaller, so more fit across; spreading makes them bigger. The way a photo app works.
      if (by < 0.8) step(1);
      else if (by > 1.25) step(-1);
    },
    onTouchEnd: () => void (apart.current = 0),
  };
}

/** Enough cards that seeing more of them at once is worth a gesture. */
const WORTH_PINCHING = 8;

/**
 * Shown once per device, on a phone, the first time a shelf holds enough cards: two dots closing in and
 * a line saying the shelf can be pinched (owner, 25 Dec 2026: people won't find the gesture by themselves).
 * Never for someone who has already pinched, and not while the welcome tour is up. It takes no touches,
 * and goes after a few seconds or as soon as they pinch.
 */
function usePinchHint(enough: boolean, across: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!enough) return;
    const wait = setTimeout(() => {
      const phone = matchMedia('(max-width: 699px) and (pointer: coarse)').matches;
      if (!phone || localStorage.getItem('pinchSeen') || localStorage.getItem('gridCols') || localStorage.getItem('tourSeen') !== '1') return;
      localStorage.setItem('pinchSeen', '1');
      setOn(true);
    }, 1200);
    return () => clearTimeout(wait);
  }, [enough]);
  useEffect(() => {
    if (!on) return;
    const gone = setTimeout(() => setOn(false), 6500);
    return () => clearTimeout(gone);
  }, [on]);
  // Pinching answers it.
  useEffect(() => {
    if (across > 2) setOn(false);
  }, [across]);
  return on;
}

export function Grid({ cards, onOpen }: { cards: WishCard[]; onOpen: (id: string) => void }) {
  const { across, ...fingers } = useColumns();
  const hint = usePinchHint(cards.length >= WORTH_PINCHING, across);
  const pile = useTally();
  const tagged = (id: string) => pile.some((x) => x.id === id);
  return (
    <>
      {hint && (
        <div className="pinch-hint" role="status">
          <span className="pinch-dots" aria-hidden>
            <i />
            <i />
          </span>
          {t.gallery.pinchHint}
        </div>
      )}
      <ul className={`grid ${across > 2 ? `grid--${across}` : ''}`} {...fingers}>
        {cards.map((c) => (
          <li key={c.id}>
            {/* The tag puts the card on the price check, to add up with others (owner, 26 Dec 2026); it changes no list. */}
            <button className={`hit-tag tile-tag ${tagged(c.id) ? 'on' : ''}`} aria-pressed={tagged(c.id)} onClick={() => tally.toggle(c)} aria-label={t.find.tallyTag(tagged(c.id), c.name, `${c.setName} ${c.number}`)}>
              <Icon name={tagged(c.id) ? 'check' : 'tag'} size="1em" />
            </button>
            <button className="tile" onClick={() => onOpen(c.id)} aria-label={`${c.name}, ${c.setName}, ${money(c.trend.now)}`}>
              <CardFace card={c} />
              <div className="tile-badges">
                <Badges card={c} />
              </div>
              <div className="tile-name">
                <span>{c.name}</span>
                {c.list === 'wish' && c.want > 1 && <em aria-label={t.gallery.wanted(c.want)}>{hearts(c.want)}</em>}
              </div>
              <Ident card={c} className="tile-set" />
              <div className="tile-price">
                <b>{money(c.trend.now)}</b>
                <Change value={c.trend.d30 ?? c.trend.d7} owned={c.list === 'binder'} />
                <Spark points={month(c.spark)} width={64} height={24} />
              </div>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The list: a comparison table on a computer (card, year's range, three-month line, price, 30-day change), compact rows on a phone. */
export function List({ cards, onOpen }: { cards: WishCard[]; onOpen: (id: string) => void }) {
  const pile = useTally();
  const tagged = (id: string) => pile.some((x) => x.id === id);
  return (
    <div className="table">
      <div className="row row--head" aria-hidden>
        <span />
        <span>{t.gallery.colCard}</span>
        <span>{t.gallery.colRange}</span>
        <span>{t.gallery.col30}</span>
        <span>{t.gallery.colPrice}</span>
        <span>{t.gallery.colChange}</span>
      </div>
      <ul className="list">
        {cards.map((c) => (
          <li key={c.id}>
            <button className="row" onClick={() => onOpen(c.id)}>
              {c.image ? <img src={pic(c.image, 'low')} onError={otherPicture(c.id)} alt="" loading="lazy" /> : <span className="row-blank" />}
              <span className="row-main">
                <span className="row-name">
                  {c.list === 'binder' && c.gotBy === 'pulled' && <Pulled />} {c.name} {c.list === 'wish' && c.want > 1 && <em>{hearts(c.want)}</em>}
                </span>
                <Ident card={c} className="row-set" />
                <span className="row-badges">
                  <Badges card={c} />
                  {c.list === 'wish' && c.target != null && <span className="row-target">{t.gallery.target(money(c.target))}</span>}
                </span>
              </span>
              <span className="row-range">{c.trend.low != null && c.trend.low !== c.trend.high ? `${money(c.trend.low)} – ${money(c.trend.high)}` : ''}</span>
              <Spark points={month(c.spark)} width={160} height={30} />
              <b className="row-now">{money(c.trend.now)}</b>
              <Change value={c.trend.d30 ?? c.trend.d7} owned={c.list === 'binder'} />
            </button>
            {/* The price-check tag, at the end of the row past the figures (owner, 26 Dec 2026); it changes no list. */}
            <button className={`hit-tag row-tag ${tagged(c.id) ? 'on' : ''}`} aria-pressed={tagged(c.id)} onClick={() => tally.toggle(c)} aria-label={t.find.tallyTag(tagged(c.id), c.name, `${c.setName} ${c.number}`)}>
              <Icon name={tagged(c.id) ? 'check' : 'tag'} size="1em" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the binder as it stands now was worth on each day we have prices for (a card counts from its first known price). */
export function binderValue(cards: WishCard[]): PricePoint[] {
  const days = [...new Set(cards.flatMap((c) => c.spark.map((p) => p.d)))].sort();
  return days.map((d) => {
    let sum = 0;
    for (const c of cards) {
      if (c.spark.length === 0) continue;
      let price = c.spark[0]!.p;
      for (const p of c.spark) {
        if (p.d > d) break;
        price = p.p;
      }
      sum += price * c.qty;
    }
    return { d, p: sum };
  });
}

/**
 * The binder at a glance, set like a statement: what it's worth and how that moved, its line over
 * the last three months, and how the cards were come by (pulled from packs against bought).
 * `compact` is the one-line form, for when the pages of pockets are what's being looked at.
 */
export function BinderSummary({ cards, compact = false }: { cards: WishCard[]; compact?: boolean }) {
  // On a phone the breakdown waits behind "Collection details", so the cards start higher up the screen.
  const [more, setMore] = useState(false);
  const value = binderValue(cards);
  const now = value[value.length - 1];
  if (!now) return null;
  const before = (days: number) => {
    const want = new Date(Date.parse(now.d) - days * 86_400_000).toISOString().slice(0, 10);
    return [...value].reverse().find((p) => p.d <= want) ?? null;
  };
  const day = before(1);
  const month = before(30);
  // A card is pulled or it isn't: everything not marked pulled counts as bought.
  const part = (pulled: boolean) => {
    const these = cards.filter((c) => (c.gotBy === 'pulled') === pulled);
    return { n: these.reduce((n, c) => n + c.qty, 0), worth: these.reduce((sum, c) => sum + (c.trend.now ?? 0) * c.qty, 0) };
  };
  const parts = [
    { key: 'pulled', name: t.gallery.pulled, ...part(true) },
    { key: 'bought', name: t.gallery.bought, ...part(false) },
  ];
  const share = (worth: number) => (now.p > 0 ? (worth / now.p) * 100 : 0);
  const today = <Change owned value={day ? now.p / day.p - 1 : null} amount={day ? now.p - day.p : undefined} />;
  if (compact)
    return (
      <p className="overview-line">
        {t.gallery.binderValue} <b>{money(now.p)}</b> {t.gallery.today(today)}
      </p>
    );
  return (
    <section className={`overview ${more ? 'is-open' : ''}`} aria-label={t.gallery.atAGlance}>
      <div className="overview-value">
        <span className="eyebrow">{t.gallery.binderValue}</span>
        <b className="figure">{money(now.p)}</b>
        <span className="overview-moves">
          <span>{t.gallery.today(today)}</span>
          <span>
            {t.gallery.thisMonth(<Change owned value={month ? now.p / month.p - 1 : null} amount={month ? now.p - month.p : undefined} />)}
          </span>
        </span>
      </div>
      <div className="overview-chart">
        <span className="eyebrow">{t.gallery.threeMonths}</span>
        <Spark points={value} width={360} height={72} />
      </div>
      <div className="overview-split">
        <span className="eyebrow">{t.gallery.bySource}</span>
        {parts.map((p) => (
          <div key={p.key} className="split-row">
            <i className={`dot split--${p.key}`} />
            <span>{p.name}</span>
            <small>
              {t.common.cards(p.n)}
            </small>
            <b>{money(p.worth)}</b>
            <small className="split-share">{Math.round(share(p.worth))}%</small>
          </div>
        ))}
        <span className="split-bar" aria-hidden>
          {parts.map((p) => p.worth > 0 && <i key={p.key} className={`split--${p.key}`} style={{ width: `${share(p.worth)}%` }} />)}
        </span>
      </div>
      <button className="overview-more" aria-expanded={more} onClick={() => setMore(!more)}>
        {t.gallery.details} <i className="chev" aria-hidden />
      </button>
    </section>
  );
}
