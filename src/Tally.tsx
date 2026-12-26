import { useEffect, useState, useSyncExternalStore } from 'react';
import { otherPicture, pic, type SearchHit } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { money } from './format.ts';
import { Icon } from './Icon.tsx';
import { t } from './i18n/index.ts';

/**
 * The price check: a pile of cards to add up, for bargaining over several at a table (owner,
 * 24 Dec 2026). Cards go on it from the tag on any found card, by search or by the live scanner.
 * It is a scratch pad, not a list: it is kept on this device only and changes nothing on the
 * wish list or the binder.
 */
export type TallyCard = Pick<SearchHit, 'id' | 'name' | 'number' | 'setName' | 'image'>;

const KEY = 'tally';
const MOST = 30;
let cards: TallyCard[] = (() => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '[]') as TallyCard[];
    return Array.isArray(kept) ? kept.filter((c) => c && typeof c.id === 'string').slice(0, MOST) : [];
  } catch {
    return [];
  }
})();
const watchers = new Set<() => void>();
const set = (next: TallyCard[]) => {
  cards = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(cards));
  } catch {
    /* private browsing: it lasts until the page closes */
  }
  watchers.forEach((w) => w());
};
const watch = (w: () => void) => (watchers.add(w), () => void watchers.delete(w));

export const tally = {
  toggle: (h: TallyCard) => set(cards.some((c) => c.id === h.id) ? cards.filter((c) => c.id !== h.id) : [{ id: h.id, name: h.name, number: h.number, setName: h.setName, image: h.image }, ...cards].slice(0, MOST)),
  remove: (id: string) => set(cards.filter((c) => c.id !== id)),
  clear: () => set([]),
};
export const useTally = () => useSyncExternalStore(watch, () => cards);

/** Today's prices for the pile; asked again only when the pile changes. `undefined` while on its way. */
const known = new Map<string, number | null>();
export function useWorth(ids: string[]) {
  const [, redraw] = useState(0);
  const [error, setError] = useState('');
  // The server prices 30 at a time; a longer pile is asked for in turns.
  const wanted = ids.filter((id) => !known.has(id)).slice(0, 30).join(',');
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    api
      .worth(wanted.split(','))
      .then((prices) => {
        for (const [id, p] of Object.entries(prices)) known.set(id, p);
        if (!gone) (setError(''), redraw((n) => n + 1));
      })
      .catch((e: Error) => !gone && setError(e.message));
    return () => void (gone = true);
  }, [wanted]);
  return { price: (id: string) => known.get(id), waiting: !!wanted && !error, error };
}

const CUTS = [0.9, 0.85, 0.8] as const;

/** The pill that floats at the bottom of the search and scan screens once the pile has a card in it. */
export function TallyBar() {
  const pile = useTally();
  const [open, setOpen] = useState(false);
  const { price, waiting } = useWorth(pile.map((c) => c.id));
  if (pile.length === 0 && !open) return null;
  const total = pile.reduce((sum, c) => sum + (price(c.id) ?? 0), 0);
  return (
    <>
      {pile.length > 0 && (
        <button className="tally-bar glass" onClick={() => setOpen(true)} aria-label={t.tally.barLabel(pile.length, money(total))}>
          <Icon name="tag" />
          <span>{t.common.cards(pile.length)}</span>
          <b>{waiting ? '…' : money(total)}</b>
        </button>
      )}
      {open && <TallySheet onClose={() => setOpen(false)} />}
    </>
  );
}

function TallySheet({ onClose }: { onClose: () => void }) {
  useBackLayer(onClose);
  const pile = useTally();
  const { price, waiting, error } = useWorth(pile.map((c) => c.id));
  const total = pile.reduce((sum, c) => sum + (price(c.id) ?? 0), 0);
  const unpriced = pile.filter((c) => price(c.id) === null).length;
  return (
    <div className="sheet tally" role="dialog" aria-modal="true" aria-label={t.tally.title}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.back}
        </button>
        <span className="where">{t.tally.title}</span>
      </header>
      <div className="sheet-body tally-body">
        {pile.length === 0 ? (
          <p className="hint">{t.tally.empty}</p>
        ) : (
          <>
            <div className="tally-total">
              <span>{t.tally.together(pile.length)}</span>
              <strong>{waiting ? '…' : money(total)}</strong>
              <dl>
                {CUTS.map((cut) => (
                  <div key={cut}>
                    <dt>{t.tally.cut(Math.round(cut * 100))}</dt>
                    <dd>{waiting ? '…' : money(total * cut)}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {error && (
              <p className="note note--bad" role="alert">
                {error}
              </p>
            )}
            {unpriced > 0 && (
              <p className="hint">{t.tally.unpriced(unpriced)}</p>
            )}
            <ul className="tally-rows">
              {pile.map((c) => (
                <li key={c.id}>
                  {c.image ? <img src={pic(c.image, 'low')} onError={otherPicture(c.id)} alt="" loading="lazy" /> : <span className="tally-blank" />}
                  <span className="tally-name">
                    <b>{c.name}</b>
                    <small>
                      <span>{c.setName}</span> · {c.number}
                    </small>
                  </span>
                  <span className="tally-price">{price(c.id) === undefined ? '…' : money(price(c.id))}</span>
                  <button className="btn btn--icon btn--quiet" onClick={() => tally.remove(c.id)} aria-label={t.tally.takeOff(c.name)}>
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="hint">{t.tally.foot}</p>
            <button className="btn btn--quiet btn--warn tally-clear" onClick={() => tally.clear()}>
              {t.tally.clearAll}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
