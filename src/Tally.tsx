import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { otherPicture, pic, type ListName, type SharedPiles, type TallyCard } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { Detail } from './Detail.tsx';
import { onFindFrom } from './findFrom.ts';
import { money } from './format.ts';
import { Icon } from './Icon.tsx';
import { t } from './i18n/index.ts';
import { useSession } from './me.ts';
import { Faces } from './People.tsx';

/**
 * The price check: a pile of cards to add up, for bargaining over several at a table (owner,
 * 24 Dec 2026). Cards go on it from the tag on any found card, by search or by the live scanner.
 * It is a scratch pad, not a list: it is kept on this device only and changes nothing on the
 * wish list or the binder, until "Add to binder" puts the whole pile there after a buy (owner,
 * 29 Dec 2026).
 */
const KEY = 'tally';
/** As many as the server lets anyone share (`PILE_MOST`). */
export const MOST = 60;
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
  /** Somebody else's pile on top of this one; false, and nothing changed, when both don't fit. */
  merge: (more: TallyCard[]) => {
    const next = [...more, ...cards.filter((c) => !more.some((m) => m.id === c.id))];
    if (next.length > MOST) return false;
    set(next);
    return true;
  },
};
export const useTally = () => useSyncExternalStore(watch, () => cards);

/** One answer for each card of the pile, kept in `known`; asked for only when the pile changes. `undefined` while on its way. */
function useEach(ids: string[], known: Map<string, number | null>, ask: (ids: string[]) => Promise<Record<string, number | null>>) {
  const [, redraw] = useState(0);
  const [error, setError] = useState('');
  // The server prices 30 at a time; a longer pile is asked for in turns.
  const wanted = ids.filter((id) => !known.has(id)).slice(0, 30).join(',');
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    ask(wanted.split(','))
      .then((answers) => {
        for (const [id, a] of Object.entries(answers)) known.set(id, a);
        if (!gone) (setError(''), redraw((n) => n + 1));
      })
      .catch((e: Error) => !gone && setError(e.message));
    return () => void (gone = true);
  }, [wanted]);
  return { of: (id: string) => known.get(id), waiting: !!wanted && !error, error };
}
const prices = new Map<string, number | null>();
/** Today's prices for the pile. */
export function useWorth(ids: string[]) {
  const { of, ...rest } = useEach(ids, prices, api.worth);
  return { price: of, ...rest };
}
const listings = new Map<string, number | null>();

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

/** What the screen under the price check needs to hear of. */
interface Told {
  /** These cards are on this list now, or on none. */
  onLists?: (ids: string[], now: ListName | null) => void;
  /** Something about your cards changed: read them again when convenient. */
  onChanged: () => void;
}

/** The pill that floats at the bottom of the search and scan screens once the pile has a card in it. */
export function TallyBar(told: Told) {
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
      {open && <TallySheet onClose={() => setOpen(false)} {...told} />}
    </>
  );
}

/**
 * TCGplayer's Mass Entry page with one of each of these products filled in ("1-623588||1-562018":
 * a product number is one exact card, where a name could be any printing of it). Its address takes
 * cards and nothing else: the condition can only be chosen on the page itself (looked into on 30 Dec 2026).
 */
const cartUrl = (products: number[]) => `https://www.tcgplayer.com/massentry?productline=Pokemon&c=${encodeURIComponent(products.map((p) => `1-${p}`).join('||'))}`;

/** Buying the whole pile on TCGplayer, and sharing it with someone in the app (owner, 30 Dec 2026). */
function BuyAndShare({ pile }: { pile: TallyCard[] }) {
  const { session } = useSession();
  const ids = pile.map((c) => c.id);
  const listing = useEach(ids, listings, api.listings);
  const products = [...new Set(ids.flatMap((id) => listing.of(id) ?? []))];
  const missing = ids.filter((id) => listing.of(id) === null).length;
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<SharedPiles['to'] | null>(null);
  const [error, setError] = useState('');
  // Who has it, and which cards they were given: with another card on the pile it can be shared again.
  const [sent, setSent] = useState<Record<string, string>>({});
  const now = ids.join();
  const keyOf = (p: SharedPiles['to'][number]) => p.friend ?? `member ${p.member}`;
  useEffect(() => {
    if (open && !to) api.piles().then((p) => setTo(p.to), (e: Error) => setError(e.message));
  }, [open, to]);
  const share = (p: SharedPiles['to'][number]) => {
    setError('');
    setSent((was) => ({ ...was, [keyOf(p)]: '…' }));
    api.sharePile(p, ids).then(
      () => setSent((was) => ({ ...was, [keyOf(p)]: now })),
      (e: Error) => (setError(e.message), setSent(({ [keyOf(p)]: _, ...rest }) => rest)),
    );
  };
  return (
    <div className="tally-buy">
      <div className="tally-buy-row">
        {!listing.waiting && products.length > 0 ? (
          <a className="btn" href={cartUrl(products)} target="_blank" rel="noreferrer">
            {t.tally.buy} <Icon name="out" />
          </a>
        ) : (
          <button className="btn" disabled>
            {t.tally.buy} <Icon name="out" />
          </button>
        )}
        {session.me?.login && (
          <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="people" /> {t.tally.share}
          </button>
        )}
      </div>
      {missing > 0 && <p className="hint">{t.tally.notListed(missing)}</p>}
      <p className="hint">{t.tally.buyHint}</p>
      {open && (
        <div className="tally-share">
          {to?.length === 0 && <p className="hint">{t.tally.nobody}</p>}
          {!!to?.length && (
            <ul aria-label={t.tally.shareWith}>
              {to.map((p) => {
                const state = sent[keyOf(p)];
                return (
                  <li key={keyOf(p)}>
                    <Faces avatars={p.avatars} />
                    <span>
                      <b>{p.name}</b>
                      <small>{p.friend ? t.tally.friend : t.tally.sameLists}</small>
                    </span>
                    {state === now ? (
                      <span className="tally-shared" role="status">
                        <Icon name="check" /> {t.tally.shared}
                      </span>
                    ) : (
                      <button className="btn" disabled={state === '…'} onClick={() => share(p)} aria-label={`${t.tally.shareWith} ${p.name}`}>
                        {state === '…' ? t.tally.sharing : t.tally.share}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {(error || listing.error) && (
        <p className="note note--bad" role="alert">
          {error || listing.error}
        </p>
      )}
    </div>
  );
}

/**
 * Price checks shared with you, at the top of every main screen until you add or dismiss them. Asked
 * for on opening, on coming back to the app, and every so often while it is in view, since the other
 * person may be standing beside you. `onTaken` is called when one has gone on your own pile.
 */
export function SharedWithYou({ onTaken }: { onTaken: () => void }) {
  const { session } = useSession();
  const [piles, setPiles] = useState<SharedPiles['received']>([]);
  const [error, setError] = useState('');
  const signedIn = !!session.me?.login;
  useEffect(() => {
    if (!signedIn) return;
    const look = () => void (document.hidden || api.piles().then((p) => setPiles(p.received), () => {}));
    look();
    const every = setInterval(look, 30_000);
    document.addEventListener('visibilitychange', look);
    return () => (clearInterval(every), document.removeEventListener('visibilitychange', look));
  }, [signedIn]);
  const drop = (id: number) => {
    setError('');
    setPiles((was) => was.filter((p) => p.id !== id));
    api.dropPile(id).catch(() => {}); // it shows again next time, and can be dismissed again
  };
  if (piles.length === 0) return null;
  return (
    <div className="shared-piles">
      {piles.map((p) => (
        <section key={p.id} aria-label={t.tally.from(p.from)}>
          <Faces avatars={p.avatars} />
          <span className="shared-who">
            <b>{t.tally.from(p.from)}</b>
            <small>{t.common.cards(p.cards.length)}</small>
          </span>
          <span className="shared-cards" aria-hidden>
            {p.cards.slice(0, 5).map((c) => c.image && <img key={c.id} src={pic(c.image, 'low')} onError={otherPicture(c.id)} alt="" />)}
          </span>
          <span className="shared-acts">
            <button className="btn" onClick={() => (tally.merge(p.cards) ? (drop(p.id), onTaken()) : setError(t.tally.tooMany(MOST)))}>
              {t.tally.take}
            </button>
            <button className="btn btn--quiet" onClick={() => drop(p.id)}>
              {t.tally.dismiss}
            </button>
          </span>
        </section>
      ))}
      {error && (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function TallySheet({ onClose, onLists, onChanged }: Told & { onClose: () => void }) {
  useBackLayer(onClose);
  // A card of the pile opened on its own page, over this one (owner, 30 Dec 2026).
  const [look, setLook] = useState<string | null>(null);
  // A link on that page (its artist, its expansion) leads to the find screen, so this one makes way.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => onFindFrom(() => closeRef.current()), []);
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
    if (done.length) (onLists?.(done, 'binder'), onChanged());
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
            <BuyAndShare pile={pile} />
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
                  <button className="tally-look" onClick={() => setLook(c.id)} aria-label={t.find.lookCloser(c.name, `${c.setName} ${c.number}`)}>
                    {c.image ? <img src={pic(c.image, 'low')} onError={otherPicture(c.id)} alt="" loading="lazy" /> : <span className="tally-blank" />}
                    <span className="tally-name">
                      <b>{c.name}</b>
                      <small>
                        <span>{c.setName}</span> · {c.number}
                      </small>
                    </span>
                    <span className="tally-price">{price(c.id) === undefined ? '…' : money(price(c.id))}</span>
                  </button>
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
      {look && (
        <Detail
          id={look}
          around={pile.map((c) => c.id)}
          onGo={setLook}
          onClose={() => setLook(null)}
          onChanged={onChanged}
          onListChange={(id, now) => {
            setLists((was) => {
              const next = new Map(was ?? []);
              now ? next.set(id, now) : next.delete(id);
              return was && next;
            });
            onLists?.([id], now);
          }}
        />
      )}
    </div>
  );
}
