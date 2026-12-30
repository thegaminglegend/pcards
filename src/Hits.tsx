import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';
import { otherPicture, pic, type ListName, type SearchHit } from '../shared/types.ts';
import { api } from './api.ts';
import { useColumns } from './columns.ts';
import { money } from './format.ts';
import { tally, useTally, useWorth } from './Tally.tsx';
import { CardName } from './CardName.tsx';
import { setOf } from './findFrom.ts';
import { t } from './i18n/index.ts';

/**
 * Found cards as pictures, each with two buttons: Add (the wish list) and Binder. Tapping one puts
 * the card there, or moves it there from the other list; tapping the list it's already on asks
 * once ("Remove?") and then takes it off. The button changes at once and the server catches up
 * behind it, so several cards can be tapped in a row; if the server says no, it changes back.
 * Pinched to three or four across on a phone, the two buttons become a heart and a binder.
 */
export function Hits({ hits, onChange, onLook, onSet, onName, searched, row = false, priced = false, compact = false }: { hits: SearchHit[]; onChange: (id: string, now: ListName | null) => void; onLook?: (id: string) => void; /** Makes each card's expansion a link to that expansion's cards. */ onSet?: (set: { id: string; name: string }) => void; /** Makes the Pokémon in each card's name a link to its cards. */ onName?: (pokemon: string) => void; /** What is being searched for now: that name leads nowhere new. */ searched?: string; row?: boolean; priced?: boolean; compact?: boolean }) {
  const pile = useTally();
  const { across, ...fingers } = useColumns('hitCols');
  const plain = !compact && !row;
  // Scanned cards show today's price under the name, so it can be read without opening the card.
  const { price } = useWorth(priced ? hits.map((h) => h.id) : []);
  const [armed, setArmed] = useState<string | null>(null);
  const [error, setError] = useState('');
  const timer = useRef(0);
  // One card's changes go to the server in the order they were tapped.
  const queue = useRef(new Map<string, Promise<unknown>>());
  useEffect(() => () => clearTimeout(timer.current), []);
  // A closer look at a card: one tap or click on its picture.
  const picture = (id: string) => onLook?.(id);

  const tap = (h: SearchHit, list: ListName) => {
    const key = `${h.id}:${list}`;
    if (h.list === list && armed !== key) {
      setArmed(key);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setArmed(null), 3500);
      return;
    }
    setArmed(null);
    const before = h.list;
    const now = h.list === list ? null : list;
    onChange(h.id, now);
    const send = (): Promise<unknown> => (now === null ? api.remove(h.id) : before === null ? api.add(h.id, now) : api.update(h.id, { list: now }));
    const turn = (queue.current.get(h.id) ?? Promise.resolve()).then(send).then(
      () => setError(''),
      (e: Error) => {
        setError(`${h.name}: ${e.message}`);
        onChange(h.id, before);
      },
    );
    queue.current.set(h.id, turn);
  };

  return (
    <>
      {error && <p className="note note--bad">{error}</p>}
      <ul className={compact ? 'hits hits--compact' : row ? 'hits hits--row' : `hits hits--plain ${across > 2 ? `hits--${across}` : ''}`} {...(plain ? fingers : {})}>
        {hits.map((h) => (
          <li key={h.id} className={`hit ${h.list ? 'hit--on' : ''}`}>
            <button className="hit-pic" onClick={() => picture(h.id)} aria-label={t.find.lookCloser(h.name, `${h.setName} ${h.number}`)} disabled={!onLook}>
              {h.image ? <img src={pic(h.image, 'low')} onError={otherPicture(h.id)} alt="" loading="lazy" draggable={false} /> : <span className="hit-blank">{t.find.noPicture}</span>}
            </button>
            {/* The tag puts the card on the price check, to add up with others; it changes no list. */}
            <button className={`hit-tag ${pile.some((c) => c.id === h.id) ? 'on' : ''}`} aria-pressed={pile.some((c) => c.id === h.id)} onClick={() => tally.toggle(h)} aria-label={t.find.tallyTag(pile.some((c) => c.id === h.id), h.name, `${h.setName} ${h.number}`)}>
              <Icon name={pile.some((c) => c.id === h.id) ? 'check' : 'tag'} size="1em" />
            </button>
            <span className="hit-name">{onName ? <CardName name={h.name} onFind={onName} now={searched} /> : h.name}</span>
            {onSet ? (
              <button className="hit-set hit-set--link" onClick={() => onSet({ id: setOf(h.id), name: h.setName })} aria-label={t.find.setMore(h.setName)} title={t.find.setMore(h.setName)}>
                <u>{h.setName}</u> · {h.number}
              </button>
            ) : (
              <span className="hit-set">
                {h.setName} · {h.number}
              </span>
            )}
            {priced && <span className={`hit-price ${price(h.id) == null ? 'hit-price--none' : ''}`}>{price(h.id) === undefined ? '…' : price(h.id) === null ? t.find.noPriceToday : money(price(h.id))}</span>}
            <span className="hit-buttons">
              {(['wish', 'binder'] as const).map((list) => {
                const on = h.list === list;
                // A card on the other list is moved, not added a second time: the button says so with an arrow.
                const moves = !on && h.list !== null;
                const ask = armed === `${h.id}:${list}`;
                return (
                  <button key={list} className={`chip ${on ? 'chip--on' : ''} ${ask ? 'chip--ask' : ''}`} aria-pressed={on} onClick={() => tap(h, list)} aria-label={t.find.listButton(on ? 'remove' : moves ? 'move' : 'add', list, h.name, `${h.setName} ${h.number}`)} title={moves ? t.find.moveTo(list) : undefined}>
                    {ask ? (
                      t.find.removeAsk
                    ) : (
                      <>
                        <span className="chip-words">
                          <Icon name={on ? 'check' : moves ? 'move' : 'plus'} size="0.95em" /> {list === 'wish' ? t.common.wishList : t.common.binder}
                        </span>
                        <span className="chip-mark">
                          <Icon name={list === 'wish' ? 'heart' : 'pages'} fill={on && list === 'wish'} size={20} />
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
