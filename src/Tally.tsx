import { useEffect, useState, useSyncExternalStore } from 'react';
import { otherPicture, pic, type ListName, type SearchHit } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { money } from './format.ts';
import { Icon } from './Icon.tsx';
import { t } from './i18n/index.ts';

/**
 * The price check: a pile of cards to add up, for bargaining over several at a table (owner,
 * 24 Dec 2026). Cards go on it from the tag on any found card, by search or by the live scanner.
 * It is a scratch pad, not a list: it is kept on this device only and changes nothing on the
 * wish list or the binder, until "Add to binder" puts the whole pile there after a buy (owner,
 * 29 Dec 2026).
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

/**
 * Puts one card of the pile in the binder: added if it is on no list, moved if it is on the wish
 * list. One that is there already is left exactly as it is. These were bought, so a card that was
 * once marked as pulled doesn't keep that mark.
 */
async function toBinder(id: string, on: ListName | null) {
  const now = on ?? (await api.add(id, 'binder')).list;
  if (now === 'wish') await api.update(id, { list: 'binder', gotBy: null });
}

/**
 * The pill that floats at the bottom of the search and scan screens once the pile has a card in it.
 * `onBinder` is told which cards the pile has just put in the binder.
 */
export function TallyBar({ onBinder }: { onBinder: (ids: string[]) => void }) {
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
      {open && <TallySheet onClose={() => setOpen(false)} onBinder={onBinder} />}
    </>
  );
}

function TallySheet({ onClose, onBinder }: { onClose: () => void; onBinder: (ids: string[]) => void }) {
  useBackLayer(onClose);
  const pile = useTally();
  const { price, waiting, error } = useWorth(pile.map((c) => c.id));
  const total = pile.reduce((sum, c) => sum + (price(c.id) ?? 0), 0);
  const unpriced = pile.filter((c) => price(c.id) === null).length;
  // Which list each card is on now, so the button can say how many it will really add.
  const [lists, setLists] = useState<Map<string, ListName> | null>(null);
  useEffect(() => {
    api.cards().then(
      (mine) => setLists(new Map(mine.map((c) => [c.id, c.list]))),
      () => setLists(new Map()), // the server says it again for each card as it is added
    );
  }, []);
  const there = pile.filter((c) => lists?.get(c.id) === 'binder').length;
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  const [failed, setFailed] = useState('');
  const addAll = async () => {
    setAdding(true);
    setFailed('');
    const todo = pile.filter((c) => lists?.get(c.id) !== 'binder');
    const done: string[] = [];
    let why = '';
    // A few at a time: quick, and gentle on the card database. The last goes first, so the newest on the pile ends up newest in the binder.
    const queue = [...todo].reverse();
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) {
          try {
            await toBinder(c.id, lists?.get(c.id) ?? null);
            done.push(c.id);
          } catch (e) {
            why = (e as Error).message;
          }
        }
      }),
    );
    if (done.length) onBinder(done);
    setLists((was) => new Map([...(was ?? []), ...done.map((id) => [id, 'binder'] as const)]));
    setAdded((n) => n + done.length);
    // All in: the pile has done its job. If some failed, they stay on it to try again.
    if (done.length === todo.length) tally.clear();
    else (done.forEach(tally.remove), setFailed(t.tally.notAll(todo.length - done.length, why)));
    setAdding(false);
  };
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
          added > 0 ? (
            <p className="tally-done" role="status">
              <Icon name="check" /> {t.tally.added(added)}
            </p>
          ) : (
            <p className="hint">{t.tally.empty}</p>
          )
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
            {/* Bought the lot: everything on the pile goes to the binder in one press. */}
            <div className="tally-add">
              {lists && there === pile.length ? (
                <p className="hint">{t.tally.allThere}</p>
              ) : (
                <>
                  <button className="btn btn--primary" disabled={!lists || adding} onClick={() => void addAll()}>
                    <Icon name="plus" /> {adding ? t.tally.adding : t.tally.addAll(pile.length - there)}
                  </button>
                  {there > 0 && <p className="hint">{t.tally.someThere(there)}</p>}
                </>
              )}
              {failed && (
                <p className="note note--bad" role="alert">
                  {failed}
                </p>
              )}
            </div>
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
